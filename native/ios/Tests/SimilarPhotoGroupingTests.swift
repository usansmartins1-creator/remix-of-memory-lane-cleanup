import XCTest

final class SimilarPhotoGroupingTests: XCTestCase {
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
        XCTAssertThrowsError(try SimilarPhotoGrouping.groups(count: 2, limit: 3) { _, _ in
            throw ComparisonError.unavailable
        })
    }
}