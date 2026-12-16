import XCTest

final class SimilarPhotoGroupingTests: XCTestCase {
    func testDecember5AcrossYearsExcludesOtherDatesAndFutureYears() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 7200) ?? .current
        guard let selected = calendar.date(from: DateComponents(year: 2026, month: 12, day: 5)) else {
            XCTFail("Invalid test date"); return
        }
        for (year, month, day, expected) in [(2024, 12, 5, true), (2023, 12, 5, true), (2026, 12, 5, true), (2027, 12, 5, false), (2024, 12, 4, false), (2024, 11, 5, false)] {
            guard let date = calendar.date(from: DateComponents(year: year, month: month, day: day)) else {
                XCTFail("Invalid test date"); return
            }
            XCTAssertEqual(SimilarPhotoGrouping.onThisDay(date, selected: selected, calendar: calendar), expected)
        }
    }

    func testFivePhotosPerDecember5StayInSeparateYearBuckets() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 7200) ?? .current
        let dates = [2024, 2023].flatMap { year in
            (0..<5).compactMap { minute in calendar.date(from: DateComponents(year: year, month: 12, day: 5, hour: 0, minute: minute)) }
        }
        XCTAssertEqual(dates.count, 10)
        let buckets = SimilarPhotoGrouping.dayBuckets(dates: dates, calendar: calendar)
        XCTAssertEqual(buckets, [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9]])
        let groups = buckets.flatMap { bucket in
            SimilarPhotoGrouping.groups(count: bucket.count, limit: 30) { _, _ in true }
                .map { indices in indices.map { bucket[$0] } }
        }
        XCTAssertEqual(groups, [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9]])
    }

    func testCalibratedDistanceCutoff() {
        XCTAssertEqual(SimilarPhotoGrouping.distanceCutoff, 15.0)
        XCTAssertTrue(SimilarPhotoGrouping.isMatch(distance: 12.0, firstBurst: nil, secondBurst: nil))
        XCTAssertTrue(SimilarPhotoGrouping.isMatch(distance: 15.0, firstBurst: nil, secondBurst: nil))
        XCTAssertFalse(SimilarPhotoGrouping.isMatch(distance: 15.01, firstBurst: nil, secondBurst: nil))
        XCTAssertFalse(SimilarPhotoGrouping.isMatch(distance: .nan, firstBurst: nil, secondBurst: nil))
    }

    func testClosestMatchesWinOverInputOrderAndGroupsHaveAtMostSix() {
        let result = SimilarPhotoGrouping.groups(count: 12, limit: 30, distance: { a, b in
            // Interleaved input: even and odd photos represent two closer sets.
            a % 2 == b % 2 ? 1 : 12
        })
        XCTAssertEqual(result, [[0, 2, 4, 6, 8, 10], [1, 3, 5, 7, 9, 11]])
        XCTAssertTrue(result.allSatisfy { $0.count <= 6 })
        XCTAssertEqual(Set(result.flatMap { $0 }).count, 12)
    }

    func testSeventhSimilarPhotoIsNotHiddenAsASingleton() {
        let result = SimilarPhotoGrouping.groups(count: 7, limit: 30, distance: { _, _ in 1 })
        XCTAssertEqual(result.map { $0.count }, [5, 2])
        XCTAssertEqual(Set(result.flatMap { $0 }), Set(0..<7))
    }

    func testClosestCandidateMustStillMatchEveryGroupMember() {
        let result = SimilarPhotoGrouping.groups(count: 4, limit: 30, distance: { a, b in
            if a == 0 && b == 1 { return 1 }
            if a == 0 && b == 2 { return 2 }
            if a == 1 && b == 2 { return .infinity }
            if b == 3 { return 3 }
            return .infinity
        })
        XCTAssertEqual(result, [[1, 3], [0, 2]])
    }

    func testKnownBurstFramesMatchWithoutMetadataChaining() {
        XCTAssertTrue(SimilarPhotoGrouping.isMatch(distance: 30, firstBurst: "burst-a", secondBurst: "burst-a"))
        XCTAssertFalse(SimilarPhotoGrouping.isMatch(distance: 30, firstBurst: "burst-a", secondBurst: "burst-b"))
        XCTAssertFalse(SimilarPhotoGrouping.isMatch(distance: 30, firstBurst: nil, secondBurst: nil))
    }

    func testSeparateShotsGroupWithoutBurstMetadata() {
        let result = SimilarPhotoGrouping.groups(count: 3, limit: 3) { a, b in
            a == 0 && b == 1
        }
        XCTAssertEqual(result, [[0, 1]])
    }

    func testUnrelatedPhotosRemainUngrouped() {
        XCTAssertEqual(SimilarPhotoGrouping.groups(count: 4, limit: 3) { _, _ in false }, [])
    }

    func testEveryPairMustMatchWithoutSimilarityChaining() {
        let result = SimilarPhotoGrouping.groups(count: 3, limit: 3) { a, b in
            (a == 0 && b == 1) || (a == 1 && b == 2)
        }
        XCTAssertEqual(result, [[0, 1]])
    }

    func testDailyLimitIsThreeGroups() {
        let result = SimilarPhotoGrouping.groups(count: 8, limit: 3) { a, b in a / 2 == b / 2 }
        XCTAssertEqual(result, [[0, 1], [2, 3], [4, 5]])
    }

    func testPhotosAppearInOnlyOneGroup() {
        let result = SimilarPhotoGrouping.groups(count: 4, limit: 3) { _, _ in true }
        XCTAssertEqual(result, [[0, 1, 2, 3]])
    }

    func testEmptyOrSingletonLibrariesAndZeroLimitHaveNoGroups() {
        XCTAssertEqual(SimilarPhotoGrouping.groups(count: 0, limit: 3) { _, _ in true }, [])
        XCTAssertEqual(SimilarPhotoGrouping.groups(count: 1, limit: 3) { _, _ in true }, [])
        XCTAssertEqual(SimilarPhotoGrouping.groups(count: 2, limit: 0) { _, _ in true }, [])
    }

    func testFailedComparisonIsNotReportedAsAnEmptyLibrary() {
        enum ComparisonError: Error { case unavailable }
        XCTAssertThrowsError(try SimilarPhotoGrouping.groups(count: 2, limit: 3, matches: { _, _ in
            throw ComparisonError.unavailable
        }))
    }
}