import Foundation

/// Complete-link grouping: every pair in a group must match. A similar middle
/// image cannot chain two unrelated images into the same deletion group.
enum SimilarPhotoGrouping {
    // Vision revision 1 distances are not normalized. The 15.0 trial cutoff
    // allows more variation in framing than 10.0 while still requiring every
    // pair in a group to match. Validate on representative device photos.
    static let distanceCutoff: Float = 15.0

    static func onThisDay(_ created: Date, selected: Date, calendar: Calendar) -> Bool {
        let actual = calendar.dateComponents([.year, .month, .day], from: created)
        let wanted = calendar.dateComponents([.year, .month, .day], from: selected)
        guard let actualYear = actual.year, let wantedYear = wanted.year else { return false }
        return actual.month == wanted.month && actual.day == wanted.day && actualYear <= wantedYear
    }

    /// Indices are isolated by exact local date before any Vision comparisons.
    static func dayBuckets(dates: [Date], calendar: Calendar) -> [[Int]] {
        let buckets = Dictionary(grouping: dates.indices) { calendar.startOfDay(for: dates[$0]) }
        return buckets.keys.sorted(by: >).compactMap { buckets[$0] }
    }

    static func isMatch(distance: Float, firstBurst: String?, secondBurst: String?) -> Bool {
        if let firstBurst = firstBurst, firstBurst == secondBurst { return true }
        return distance.isFinite && distance <= distanceCutoff
    }

    static func groups(count: Int, limit: Int, matches: (Int, Int) throws -> Bool) rethrows -> [[Int]] {
        guard count > 1, limit > 0 else { return [] }
        var clusters: [[Int]] = []
        for index in 0..<count {
            var destination: Int?
            for clusterIndex in clusters.indices {
                if try clusters[clusterIndex].allSatisfy({ try matches($0, index) }) {
                    destination = clusterIndex
                    break
                }
            }
            if let destination = destination {
                clusters[destination].append(index)
            } else {
                clusters.append([index])
            }
        }
        return Array(clusters.filter { $0.count > 1 }.prefix(limit))
    }
}