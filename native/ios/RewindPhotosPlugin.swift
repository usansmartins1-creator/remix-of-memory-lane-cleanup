import Capacitor
import Photos
import UIKit

/// Add this file to the wrapper's iOS App target and register the instance in its bridge.
@objc(RewindPhotosPlugin)
public class RewindPhotosPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RewindPhotosPlugin"
    public let jsName = "RewindPhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getOnThisDay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getScreenshots", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSimilarGroups", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteAssets", returnType: CAPPluginReturnPromise)
    ]

    @objc func requestPermission(_ call: CAPPluginCall) {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
            call.resolve(["status": status == .authorized ? "authorized" : status == .limited ? "limited" : "denied"])
        }
    }

    private func authorized(_ call: CAPPluginCall) -> Bool {
        let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        guard status == .authorized || status == .limited else {
            call.reject("Photo access is off. Enable Photos access in iPhone Settings.")
            return false
        }
        return true
    }

    private func photos() -> PHFetchResult<PHAsset> {
        let options = PHFetchOptions()
        options.includeAllBurstAssets = true
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        return PHAsset.fetchAssets(with: .image, options: options)
    }

    private func requestedDay(_ call: CAPPluginCall) -> Date? {
        guard let value = call.getString("date") else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: value)
    }

    @objc func getOnThisDay(_ call: CAPPluginCall) {
        guard authorized(call) else { return }
        guard let day = requestedDay(call) else { call.reject("Invalid date"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let calendar = Calendar.current
            let wanted = calendar.dateComponents([.year, .month, .day], from: day)
            var matches: [PHAsset] = []
            self.photos().enumerateObjects { asset, _, _ in
                guard let date = asset.creationDate, !asset.mediaSubtypes.contains(.photoScreenshot) else { return }
                let parts = calendar.dateComponents([.year, .month, .day], from: date)
                if parts.month == wanted.month && parts.day == wanted.day && (parts.year ?? 0) < (wanted.year ?? 0) {
                    matches.append(asset)
                }
            }
            matches.sort { ($0.creationDate ?? .distantPast) < ($1.creationDate ?? .distantPast) }
            self.serialize(matches) { call.resolve(["assets": $0]) }
        }
    }

    @objc func getScreenshots(_ call: CAPPluginCall) {
        guard authorized(call) else { return }
        let limit = max(0, min(call.getInt("limit") ?? 10, 100))
        DispatchQueue.global(qos: .userInitiated).async {
            var matches: [PHAsset] = []
            self.photos().enumerateObjects { asset, _, stop in
                if matches.count >= limit { stop.pointee = true; return }
                if asset.mediaSubtypes.contains(.photoScreenshot) { matches.append(asset) }
            }
            self.serialize(matches) { call.resolve(["assets": $0]) }
        }
    }

    @objc func getSimilarGroups(_ call: CAPPluginCall) {
        guard authorized(call) else { return }
        guard let day = requestedDay(call) else { call.reject("Invalid date"); return }
        let limit = max(0, min(call.getInt("limit") ?? 3, 30))
        DispatchQueue.global(qos: .userInitiated).async {
            var bursts: [String: [PHAsset]] = [:]
            self.photos().enumerateObjects { asset, _, _ in
                guard let burst = asset.burstIdentifier, let date = asset.creationDate,
                      Calendar.current.isDate(date, inSameDayAs: day) else { return }
                bursts[burst, default: []].append(asset)
            }
            let selected = bursts.filter { $0.value.count > 1 }.sorted { $0.key < $1.key }.prefix(limit)
            let work = DispatchGroup()
            let lock = NSLock()
            var output: [[String: Any]] = []
            for (id, assets) in selected {
                work.enter()
                self.serialize(assets) { rows in
                    lock.lock(); output.append(["id": id, "assets": rows]); lock.unlock()
                    work.leave()
                }
            }
            work.notify(queue: .main) { call.resolve(["groups": output.sorted { ($0["id"] as? String ?? "") < ($1["id"] as? String ?? "") }]) }
        }
    }

    private func size(_ asset: PHAsset, completion: @escaping (Int64) -> Void) {
        guard let resource = PHAssetResource.assetResources(for: asset).first(where: { $0.type == .photo || $0.type == .fullSizePhoto }) else {
            completion(0); return
        }
        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = true
        let lock = NSLock()
        var bytes: Int64 = 0
        PHAssetResourceManager.default().requestData(for: resource, options: options, dataReceivedHandler: { data in
            lock.lock(); bytes += Int64(data.count); lock.unlock()
        }, completionHandler: { error in completion(error == nil ? bytes : 0) })
    }

    private func serialize(_ assets: [PHAsset], completion: @escaping ([[String: Any]]) -> Void) {
        let group = DispatchGroup()
        let lock = NSLock()
        var rows: [Int: [String: Any]] = [:]
        for (index, asset) in assets.enumerated() {
            group.enter()
            let options = PHImageRequestOptions()
            options.deliveryMode = .highQualityFormat
            options.resizeMode = .fast
            options.isNetworkAccessAllowed = true
            PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: 900, height: 1300), contentMode: .aspectFit, options: options) { image, info in
                if (info?[PHImageResultIsDegradedKey] as? Bool) == true { return }
                guard let data = image?.jpegData(compressionQuality: 0.85) else { group.leave(); return }
                self.size(asset) { bytes in
                    var row: [String: Any] = [
                        "id": asset.localIdentifier,
                        "uri": "data:image/jpeg;base64," + data.base64EncodedString(),
                        "kind": asset.mediaSubtypes.contains(.photoScreenshot) ? "screenshot" : "photo",
                        "takenAt": ISO8601DateFormatter().string(from: asset.creationDate ?? .distantPast),
                        "sizeBytes": bytes,
                        "width": asset.pixelWidth, "height": asset.pixelHeight
                    ]
                    if let burst = asset.burstIdentifier { row["burstId"] = burst }
                    lock.lock(); rows[index] = row; lock.unlock()
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) { completion(assets.indices.compactMap { rows[$0] }) }
    }

    @objc func deleteAssets(_ call: CAPPluginCall) {
        guard authorized(call) else { return }
        let ids = call.getArray("ids", String.self) ?? []
        guard !ids.isEmpty else { call.resolve(["deleted": [], "freedBytes": 0]); return }
        let found = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
        let work = DispatchGroup()
        let lock = NSLock()
        var bytes: Int64 = 0
        var actual: [String] = []
        found.enumerateObjects { asset, _, _ in
            actual.append(asset.localIdentifier)
            work.enter()
            self.size(asset) { size in lock.lock(); bytes += size; lock.unlock(); work.leave() }
        }
        work.notify(queue: .main) {
            PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.deleteAssets(found) }) { success, error in
                if success { call.resolve(["deleted": actual, "freedBytes": bytes]) }
                else { call.reject(error?.localizedDescription ?? "Deletion cancelled. No cleanup was recorded.") }
            }
        }
    }
}