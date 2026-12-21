import Capacitor
import Photos
import UIKit
import Vision
import UserNotifications
import AVFAudio
import AVFoundation

/// Add this file to the wrapper's iOS App target and register the instance in its bridge.
@objc(RewindPhotosPlugin)
public class RewindPhotosPlugin: CAPPlugin, CAPBridgedPlugin {
    // Home and cleanup can request a scan together; serialize work to bound
    // thumbnail/Vision memory use. Nothing is uploaded or written to Photos.
    private static let similarityQueue = DispatchQueue(label: "RewindPhotos.similarity", qos: .userInitiated)
    public let identifier = "RewindPhotosPlugin"
    public let jsName = "RewindPhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getOnThisDay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getScreenshots", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSimilarGroups", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSimilarVideos", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getVideoSource", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteAssets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleReminder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelReminder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recordAppVisit", returnType: CAPPluginReturnPromise)
    ]

    private var foregroundObserver: NSObjectProtocol?
    private var videoExport: AVAssetExportSession?
    private var videoRequest = UUID()
    private var exportedVideoURL: URL?

    private func reminderIdentifier(_ date: Date) -> String {
        let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return "rewind.daily.\(parts.year ?? 0)-\(parts.month ?? 0)-\(parts.day ?? 0)"
    }

    private func markVisited() {
        // Native cancellation also covers slow, offline, or failed web-page loads.
        let center = UNUserNotificationCenter.current()
        let today = reminderIdentifier(Date())
        center.removePendingNotificationRequests(withIdentifiers: ["rewind.daily", today])
        center.removeDeliveredNotifications(withIdentifiers: ["rewind.daily", today])
    }

    @objc func recordAppVisit(_ call: CAPPluginCall) {
        markVisited()
        call.resolve()
    }

    deinit {
        if let observer = foregroundObserver { NotificationCenter.default.removeObserver(observer) }
        videoExport?.cancelExport()
        if let url = exportedVideoURL { try? FileManager.default.removeItem(at: url) }
    }

    public override func load() {
        markVisited()
        foregroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.markVisited()
        }
        // WKWebView music should remain audible with the iPhone silent switch on.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
    }

    @objc func scheduleReminder(_ call: CAPPluginCall) {
        guard let body = call.getString("body"), !body.isEmpty else { call.reject("Missing reminder text"); return }
        let hour = call.getInt("hour") ?? 18
        let minute = call.getInt("minute") ?? 0
        guard (0...23).contains(hour), (0...59).contains(minute) else { call.reject("Invalid reminder time"); return }
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, error in
            guard error == nil else { call.reject("Notification permission couldn't be checked", nil, error); return }
            guard granted else { call.resolve(["enabled": false]); return }
            let content = UNMutableNotificationContent()
            content.title = "Memory Lane"
            content.body = body
            content.sound = .default
            let skipToday = call.getBool("skipToday") ?? false
            let days = max(1, min(call.getInt("days") ?? 60, 60))
            center.getPendingNotificationRequests { pending in
                center.removePendingNotificationRequests(withIdentifiers: ["rewind.daily"] + pending.map(\.identifier).filter { $0.hasPrefix("rewind.daily.") })
                // One-shot alerts for future days; opening the app reschedules from tomorrow, so visited days get none.
                let calendar = Calendar.current
                let work = DispatchGroup()
                let lock = NSLock()
                var failure: Error?
                let first = skipToday ? 1 : 0
                for offset in first..<(first + days) {
                    guard let day = calendar.date(byAdding: .day, value: offset, to: Date()) else { continue }
                    var parts = calendar.dateComponents([.year, .month, .day], from: day)
                    parts.hour = hour; parts.minute = minute
                    guard let fire = calendar.date(from: parts), fire > Date() else { continue }
                    let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
                    work.enter()
                    center.add(UNNotificationRequest(identifier: self.reminderIdentifier(day), content: content, trigger: trigger)) { error in
                        if let error = error { lock.lock(); failure = error; lock.unlock() }
                        work.leave()
                    }
                }
                work.notify(queue: .main) {
                    if let failure = failure { call.reject("The daily reminder couldn't be saved", nil, failure) }
                    else { call.resolve(["enabled": true]) }
                }
            }
        }
    }

    @objc func cancelReminder(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            center.removePendingNotificationRequests(withIdentifiers: ["rewind.daily"] + pending.map(\.identifier).filter { $0.hasPrefix("rewind.daily.") })
            call.resolve()
        }
    }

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

    /// Only the selected video is requested. Scans still use poster frames only.
    @objc func getVideoSource(_ call: CAPPluginCall) {
        guard authorized(call) else { return }
        guard let id = call.getString("id"), !id.isEmpty else { call.reject("Missing video ID"); return }
        DispatchQueue.main.async {
            let request = UUID()
            self.videoRequest = request
            self.videoExport?.cancelExport()
            let options = PHFetchOptions()
            options.includeAllBurstAssets = true
            guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: options).firstObject,
                  asset.mediaType == .video else { call.reject("This video is no longer available."); return }
            let videoOptions = PHVideoRequestOptions()
            videoOptions.version = .current
            videoOptions.deliveryMode = .highQualityFormat
            videoOptions.isNetworkAccessAllowed = true
            PHImageManager.default().requestAVAsset(forVideo: asset, options: videoOptions) { avAsset, _, _ in
                DispatchQueue.main.async {
                    guard self.videoRequest == request else { call.reject("Video request replaced."); return }
                    guard let avAsset = avAsset else { call.reject("This video couldn't be loaded from Photos."); return }
                    // Ordinary videos play directly from Photos without copying the movie.
                    if let source = avAsset as? AVURLAsset {
                        call.resolve(["url": source.url.absoluteString])
                        return
                    }
                    // Edited/composed assets have no file URL. Export only on explicit Play.
                    guard let exporter = AVAssetExportSession(asset: avAsset, presetName: AVAssetExportPresetMediumQuality),
                          exporter.supportedFileTypes.contains(.mp4) else { call.reject("This video can't be prepared for playback."); return }
                    let url = FileManager.default.temporaryDirectory.appendingPathComponent("rewind-preview-\(UUID().uuidString).mp4")
                    exporter.outputURL = url
                    exporter.outputFileType = .mp4
                    self.videoExport = exporter
                    exporter.exportAsynchronously {
                        DispatchQueue.main.async {
                            guard exporter.status == .completed, self.videoRequest == request else {
                                try? FileManager.default.removeItem(at: url)
                                call.reject("This video couldn't be prepared for playback.")
                                return
                            }
                            if let previous = self.exportedVideoURL { try? FileManager.default.removeItem(at: previous) }
                            self.exportedVideoURL = url
                            self.videoExport = nil
                            call.resolve(["url": url.absoluteString])
                        }
                    }
                }
            }
        }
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
        let excluded = Set(call.getArray("excludeIds", String.self) ?? [])
        let day = requestedDay(call)
        if call.getString("date") != nil && day == nil { call.reject("Invalid date"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            var matches: [PHAsset] = []
            self.photos().enumerateObjects { asset, _, stop in
                if matches.count >= limit { stop.pointee = true; return }
                guard !excluded.contains(asset.localIdentifier), asset.mediaSubtypes.contains(.photoScreenshot) else { return }
                if let day = day {
                    guard let created = asset.creationDate, Calendar.current.isDate(created, inSameDayAs: day) else { return }
                }
                matches.append(asset)
            }
            self.serialize(matches) { call.resolve(["assets": $0]) }
        }
    }

    @objc func getSimilarGroups(_ call: CAPPluginCall) { similarGroups(call, mediaType: .image) }

    /// Similar takes: videos are compared by their poster frame, so nothing is decoded or downloaded in full.
    @objc func getSimilarVideos(_ call: CAPPluginCall) { similarGroups(call, mediaType: .video) }

    private func similarGroups(_ call: CAPPluginCall, mediaType: PHAssetMediaType) {
        let noun = mediaType == .video ? "videos" : "photos"
        guard authorized(call) else { return }
        guard let day = requestedDay(call) else { call.reject("Invalid date"); return }
        let limit = max(0, min(call.getInt("limit") ?? 3, 30))
        let reviewed = Set(call.getArray("excludeIds", String.self) ?? [])
        guard limit > 0 else { call.resolve(["groups": []]); return }
        Self.similarityQueue.async {
            let calendar = Calendar.current
            let options = PHFetchOptions()
            options.includeAllBurstAssets = true
            options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
            var candidates: [PHAsset] = []
            PHAsset.fetchAssets(with: mediaType, options: options).enumerateObjects { asset, _, _ in
                guard let created = asset.creationDate, !asset.mediaSubtypes.contains(.photoScreenshot), !reviewed.contains(asset.localIdentifier),
                      SimilarPhotoGrouping.onThisDay(created, selected: day, calendar: calendar) else { return }
                candidates.append(asset)
            }
            // PhotoKit does not support sorting fetches by localIdentifier.
            candidates.sort {
                let firstDate = $0.creationDate ?? .distantPast
                let secondDate = $1.creationDate ?? .distantPast
                return firstDate == secondDate ? $0.localIdentifier < $1.localIdentifier : firstDate > secondDate
            }
            guard candidates.count > 1 else {
                call.resolve([
                    "groups": [],
                    "diagnostics": [
                        "assetCount": candidates.count,
                        "comparisons": 0,
                        "matchedPairs": 0,
                        "nearestDistance": NSNull(),
                        "threshold": SimilarPhotoGrouping.distanceCutoff
                    ]
                ])
                return
            }
            do {
                var comparisons = 0
                var matchedPairs = 0
                var nearestDistance = Float.infinity
                var clusters: [[PHAsset]] = []
                let buckets = SimilarPhotoGrouping.dayBuckets(
                    dates: candidates.map { $0.creationDate ?? .distantPast }, calendar: calendar
                )
                for bucket in buckets where bucket.count > 1 {
                    // Release this day's features before scanning another year.
                    // No feature-print comparison can cross an exact date boundary.
                    let dailyGroups: [[PHAsset]] = try autoreleasepool {
                        let assets = bucket.map { candidates[$0] }
                        let features = try assets.map { asset in
                            try autoreleasepool { try self.featurePrint(asset) }
                        }
                        let indices = try SimilarPhotoGrouping.groups(count: assets.count, limit: limit, distance: { first, second in
                            comparisons += 1
                            var distance: Float = 0
                            try features[first].computeDistance(&distance, to: features[second])
                            if distance.isFinite { nearestDistance = min(nearestDistance, distance) }
                            let matched = SimilarPhotoGrouping.isMatch(
                                distance: distance,
                                firstBurst: assets[first].burstIdentifier,
                                secondBurst: assets[second].burstIdentifier
                            )
                            if matched { matchedPairs += 1 }
                            // Nonmatches cannot join a group; matching burst frames
                            // retain their actual visual distance for ranking.
                            return matched ? (distance.isFinite ? distance : 0) : Float.infinity
                        })
                        return indices.map { group in group.map { assets[$0] } }
                    }
                    clusters.append(contentsOf: dailyGroups)
                }
                let nearest: Any = nearestDistance.isFinite ? NSNumber(value: nearestDistance) : NSNull()
                let diagnostics: [String: Any] = [
                    "assetCount": candidates.count,
                    "comparisons": comparisons,
                    "matchedPairs": matchedPairs,
                    "nearestDistance": nearest,
                    "threshold": SimilarPhotoGrouping.distanceCutoff
                ]
                let work = DispatchGroup()
                let lock = NSLock()
                var output: [Int: [String: Any]] = [:]
                var displayFailed = false
                for (index, assets) in clusters.enumerated() {
                    guard let first = assets.first else { continue }
                    work.enter()
                    self.serialize(assets) { rows in
                        lock.lock()
                        if rows.count == assets.count {
                            output[index] = ["id": "similar-" + first.localIdentifier, "assets": rows]
                        } else {
                            displayFailed = true
                        }
                        lock.unlock()
                        work.leave()
                    }
                }
                work.notify(queue: .main) {
                    if displayFailed {
                        call.reject("Similar \(noun) were found, but couldn't be loaded. Check your iCloud connection and try again.")
                    } else {
                        call.resolve(["groups": clusters.indices.compactMap { output[$0] }, "diagnostics": diagnostics])
                    }
                }
            } catch {
                call.reject("Similar \(noun) couldn't be checked. Make sure your iCloud \(noun) are available, then try again.", nil, error)
            }
        }
    }

    private func featurePrint(_ asset: PHAsset) throws -> VNFeaturePrintObservation {
        let options = PHImageRequestOptions()
        options.isSynchronous = true
        options.deliveryMode = .highQualityFormat
        options.resizeMode = .exact
        options.isNetworkAccessAllowed = true
        var thumbnail: UIImage?
        var failure: Error?
        PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: 384, height: 384), contentMode: .aspectFit, options: options) { image, info in
            if (info?[PHImageResultIsDegradedKey] as? Bool) == true { return }
            thumbnail = image
            failure = info?[PHImageErrorKey] as? Error
        }
        if let failure = failure { throw failure }
        guard let thumbnail = thumbnail, let data = thumbnail.jpegData(compressionQuality: 0.9) else {
            throw NSError(domain: "RewindPhotos", code: 1, userInfo: [NSLocalizedDescriptionKey: "Photo thumbnail is unavailable."])
        }
        let request = VNGenerateImageFeaturePrintRequest()
        request.revision = VNGenerateImageFeaturePrintRequestRevision1
        request.imageCropAndScaleOption = .scaleFit
        // Encoded UIImage data preserves orientation; do not assume CGImage .up.
        try VNImageRequestHandler(data: data, options: [:]).perform([request])
        guard let feature = request.results?.first as? VNFeaturePrintObservation else {
            throw NSError(domain: "RewindPhotos", code: 2, userInfo: [NSLocalizedDescriptionKey: "Visual comparison is unavailable."])
        }
        return feature
    }

    private func photoResource(_ asset: PHAsset) -> PHAssetResource? {
        let video = asset.mediaType == .video
        return PHAssetResource.assetResources(for: asset).first(where: {
            video ? ($0.type == .video || $0.type == .fullSizeVideo) : ($0.type == .photo || $0.type == .fullSizePhoto)
        })
    }

    /// Size from PhotoKit metadata only; 0 when iOS does not know it without downloading.
    private func knownSize(_ asset: PHAsset) -> Int64 {
        guard let resource = photoResource(asset) else { return 0 }
        return max(0, (resource.value(forKey: "fileSize") as? NSNumber)?.int64Value ?? 0)
    }

    private func size(_ asset: PHAsset, completion: @escaping (Int64) -> Void) {
        guard let resource = photoResource(asset) else { completion(0); return }
        // PhotoKit metadata gives the size instantly; downloading the file just to count bytes made loading slow.
        let known = knownSize(asset)
        if known > 0 { completion(known); return }
        // Never download a whole video just to count its bytes.
        if asset.mediaType == .video { completion(0); return }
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
                        "kind": asset.mediaType == .video ? "video" : asset.mediaSubtypes.contains(.photoScreenshot) ? "screenshot" : "photo",
                        "takenAt": ISO8601DateFormatter().string(from: asset.creationDate ?? .distantPast),
                        "sizeBytes": bytes,
                        "width": asset.pixelWidth, "height": asset.pixelHeight
                    ]
                    if asset.mediaType == .video { row["durationSeconds"] = asset.duration }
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
        var seen = Set<String>()
        let ids = (call.getArray("ids", String.self) ?? []).filter { seen.insert($0).inserted }
        guard !ids.isEmpty else { call.resolve(["deleted": [], "unavailable": [], "freedBytes": 0]); return }
        // Metadata reads stay off the main queue, and sizes never trigger an iCloud download.
        DispatchQueue.global(qos: .userInitiated).async {
            // Similar scans include every burst frame, so deletion must find them too.
            let options = PHFetchOptions()
            options.includeAllBurstAssets = true
            let found = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: options)
            var targets: [PHAsset] = []
            var bytes: Int64 = 0
            found.enumerateObjects { asset, _, _ in
                // One undeletable photo (e.g. synced from a computer) would fail the whole request.
                guard asset.canPerform(.delete) else { return }
                targets.append(asset)
                bytes += self.knownSize(asset)
            }
            let deleted = targets.map { $0.localIdentifier }
            let removable = Set(deleted)
            // Already gone, or iOS does not allow deleting it: report so the app stops retrying.
            let unavailable = ids.filter { !removable.contains($0) }
            guard !targets.isEmpty else {
                call.resolve(["deleted": [], "unavailable": unavailable, "freedBytes": 0]); return
            }
            PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.deleteAssets(targets as NSArray) }) { success, error in
                if success { call.resolve(["deleted": deleted, "unavailable": unavailable, "freedBytes": bytes]) }
                else { call.reject(error?.localizedDescription ?? "Deletion cancelled. No cleanup was recorded.") }
            }
        }
    }
}
