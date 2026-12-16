import Foundation

/// Complete-link grouping: every pair in a group must match. A similar middle
/// image cannot chain two unrelated images into the same deletion group.
enum SimilarPhotoGrouping {
    // Vision revision 1 distances are not normalized. The 15.0 trial cutoff
    // allows more variation in framing than 10.0 while still requiring every
    // pair in a group to match. Validate on representative device photos.
    static let distanceCutoff: Float = 15.0
    static let maxGroupSize = 6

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
        try groups(count: count, limit: limit, distance: { a, b in
            try matches(a, b) ? 0 : Float.infinity
        })
    }

    /// Lower Vision distance means greater similarity. Cache each pair once,
    /// seed with the closest pair, then add the closest compatible photo.
    static func groups(count: Int, limit: Int, distance: (Int, Int) throws -> Float) rethrows -> [[Int]] {
        guard count > 1, limit > 0 else { return [] }
        var scores: [Int: Float] = [:]
        for a in 0..<(count - 1) {
            for b in (a + 1)..<count {
                let value = try distance(a, b)
                scores[a * count + b] = value.isFinite ? value : .infinity
            }
        }
        func score(_ a: Int, _ b: Int) -> Float {
            scores[min(a, b) * count + max(a, b)] ?? .infinity
        }
        var remaining = Array(0..<count)
        var clusters: [[Int]] = []
        while remaining.count > 1 {
            var seed: [Int] = []
            var best = Float.infinity
            for (offset, a) in remaining.dropLast().enumerated() {
                for b in remaining.dropFirst(offset + 1) {
                    let value = score(a, b)
                    if value < best { best = value; seed = [a, b] }
                }
            }
            guard !seed.isEmpty else { break }
            var cluster = seed
            remaining.removeAll { seed.contains($0) }
            while cluster.count < maxGroupSize {
                var next: Int?
                var closest = Float.infinity
                for candidate in remaining {
                    let values = cluster.map { score($0, candidate) }
                    guard values.allSatisfy({ $0.isFinite }) else { continue }
                    let average = values.reduce(0, +) / Float(values.count)
                    if average < closest { closest = average; next = candidate }
                }
                guard let next = next else { break }
                cluster.append(next)
                remaining.removeAll { $0 == next }
            }
            clusters.append(cluster)
        }
        // Avoid hiding a seventh matching photo: split 6+1 into 5+2 using
        // its closest partner, without creating singletons or unrelated pairs.
        for singleton in remaining {
            var partner: (cluster: Int, photo: Int)?
            var closest = Float.infinity
            for index in clusters.indices where clusters[index].count > 2 {
                for photo in clusters[index] {
                    let value = score(singleton, photo)
                    if value < closest { closest = value; partner = (index, photo) }
                }
            }
            if let partner = partner {
                clusters[partner.cluster].removeAll { $0 == partner.photo }
                clusters.append([partner.photo, singleton])
            }
        }
        return Array(clusters.prefix(limit))
    }
}