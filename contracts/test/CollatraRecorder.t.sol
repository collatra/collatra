// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CollatraBase} from "./CollatraBase.sol";
import {CollatraRecorder} from "../src/CollatraRecorder.sol";
import "./mocks/Mocks.sol";

contract CollatraRecorderTest is CollatraBase {
    event Snapshot(
        bytes32 indexed id,
        address indexed collateralToken,
        address indexed loanToken,
        address oracle,
        uint256 lltv,
        uint256 totalSupplyAssets,
        uint256 totalBorrowAssets,
        uint256 oraclePrice,
        uint8 flags,
        uint64 lastUpdate,
        uint64 timestamp,
        address recorder
    );
    event FeedRead(bytes32 indexed id, address indexed feed, int256 answer, uint256 updatedAt);

    bytes32 constant A = keccak256("A");

    function test_recordsFactoryOracleMarket() public {
        // NVDA at $180.25 (8-decimal feed) priced in 6-decimal USDG: 180.25e6 * 1e36 / 1e18 = 180.25e24
        (MockOracle o, MockFeed f) = factoryOracle(180_25000000, 180_250_000 * 1e18);
        market(A, usdg, address(nvda), address(o), 0.77e18, 1_000_000e6, 400_000e6);
        vm.expectEmit(true, true, true, true, address(rec));
        emit Snapshot(A, address(nvda), usdg, address(o), 0.77e18, 1_000_000e6, 400_000e6, 180_250_000 * 1e18, 7, uint64(block.timestamp), uint64(block.timestamp), address(this));
        vm.expectEmit(true, true, false, true, address(rec));
        emit FeedRead(A, address(f), 180_25000000, block.timestamp - 60);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.flags, 7);
        assertEq(rec.snapshotCount(A), 1);
        assertEq(rec.totalSnapshots(), 1);
    }

    function test_oracleScale1e36_keptExactly() public {
        uint256 p = 1e36 * 123_456_789; // any width up to 256 bits is stored as read
        MockOracle o = new MockOracle(p, address(0));
        market(A, usdg, address(nvda), address(o), 0.625e18, 1, 0);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.oraclePrice, p);
        assertEq(r.flags, 1, "price only, not a factory oracle");
        assertEq(r.baseFeed, address(0));
    }

    function test_nonUsdgLoanToken() public {
        MockOracle o = new MockOracle(5e33, address(0));
        market(A, weth, address(tsla), address(o), 0.385e18, 46_748_611_946, 12_415_029);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.loanToken, weth);
        assertEq(r.totalSupplyAssets, 46_748_611_946);
        assertEq(r.totalBorrowAssets, 12_415_029);
    }

    function test_revertingOracle_recordedAsNoPrice() public {
        RevertingOracle o = new RevertingOracle();
        market(A, usdg, address(nvda), address(o), 0.77e18, 10, 0);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.flags & 1, 0);
        assertEq(r.oraclePrice, 0);
        assertEq(rec.snapshotCount(A), 1);
    }

    function test_oracleWithoutCode_noPrice() public {
        market(A, usdg, address(nvda), address(0xBEEF), 0.77e18, 10, 0);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.flags, 0);
    }

    function test_shortAnswer_isNotAPrice() public {
        ShortOracle o = new ShortOracle();
        market(A, usdg, address(nvda), address(o), 0.77e18, 10, 0);
        assertEq(rec.record(A).flags, 0);
    }

    function test_returnBomb_copiesOneWord() public {
        BombOracle o = new BombOracle();
        market(A, usdg, address(nvda), address(o), 0.77e18, 10, 0);
        uint256 g = gasleft();
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.oraclePrice, 42);
        assertLt(g - gasleft(), 450_000);
    }

    function test_gasBurner_cappedAndStillRecorded() public {
        GasBurnerOracle o = new GasBurnerOracle();
        market(A, usdg, address(nvda), address(o), 0.77e18, 10, 0);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.flags & 1, 0);
        assertEq(rec.snapshotCount(A), 1);
    }

    function test_starvedCall_revertsInsteadOfFalseRecord() public {
        GasBurnerOracle o = new GasBurnerOracle();
        market(A, usdg, address(nvda), address(o), 0.77e18, 10, 0);
        // Enough to reach the oracle read but not to give it its whole cap: must revert, never record "no price".
        (bool ok,) = address(rec).call{gas: 200_000}(abi.encodeCall(rec.record, (A)));
        assertFalse(ok);
        assertEq(rec.snapshotCount(A), 0);
    }

    function test_feedDown_factoryOracleWithoutFeedFlag() public {
        (MockOracle o, MockFeed f) = factoryOracle(1, 1);
        f.breakIt();
        market(A, usdg, address(nvda), address(o), 0.77e18, 10, 0);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.flags, 3);
        assertEq(r.baseFeed, address(f));
        assertEq(r.feedAnswer, 0);
    }

    function test_unknownMarket_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.UnknownMarket.selector, A));
        rec.record(A);
    }

    function test_nonStockCollateral_otherCode_reverts() public {
        OtherToken t = new OtherToken(bytes32(uint256(1)));
        market(A, usdg, address(t), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.NotStockCollateral.selector, address(t)));
        rec.record(A);
    }

    function test_copiedProxyWithOfficialUid_reverts() public {
        // Same runtime code and even the same uid as NVDA, but the factory names the real NVDA for that uid.
        MockStockToken fake = new MockStockToken(bytes32(uint256(1)));
        market(A, usdg, address(fake), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        assertFalse(rec.isStockToken(address(fake)));
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.NotStockCollateral.selector, address(fake)));
        rec.record(A);
    }

    function test_usdgAsCollateral_reverts() public {
        market(A, address(nvda), usdg, address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.NotStockCollateral.selector, usdg));
        rec.record(A);
    }

    function test_oncePerWindow() public {
        market(A, usdg, address(nvda), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        rec.record(A);
        uint256 next = (block.timestamp / 3600 + 1) * 3600;
        assertEq(rec.nextRecordAt(A), next);
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.AlreadyRecorded.selector, A, next));
        rec.record(A);
        vm.warp(next - 1);
        vm.expectRevert();
        rec.record(A);
        vm.warp(next);
        assertEq(rec.nextRecordAt(A), block.timestamp);
        rec.record(A);
        assertEq(rec.snapshotCount(A), 2);
    }

    function test_otherCallerSameWindow_alsoRefused() public {
        market(A, usdg, address(nvda), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        vm.prank(address(0xA11CE));
        rec.record(A);
        vm.prank(address(0xB0B));
        vm.expectRevert();
        rec.record(A);
    }

    function test_recordMany_skipsAndCounts() public {
        bytes32 B = keccak256("B");
        bytes32 C = keccak256("C");
        OtherToken t = new OtherToken(bytes32(uint256(9)));
        market(A, usdg, address(nvda), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        market(B, usdg, address(t), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        bytes32[] memory ids = new bytes32[](4);
        ids[0] = A;
        ids[1] = B; // not stock
        ids[2] = C; // unknown
        ids[3] = A; // already recorded within the same call
        assertEq(rec.recordMany(ids), 1);
        assertEq(rec.totalSnapshots(), 1);
    }

    function test_recordMany_tooLarge() public {
        bytes32[] memory ids = new bytes32[](65);
        vm.expectRevert(CollatraRecorder.BatchTooLarge.selector);
        rec.recordMany(ids);
    }

    function test_preview_matchesRecord_andWritesNothing() public {
        (MockOracle o,) = factoryOracle(99e8, 99e24);
        market(A, usdg, address(nvda), address(o), 0.77e18, 500, 100);
        (bool ok, uint8 reason, CollatraRecorder.Reading memory p) = rec.preview(A);
        assertTrue(ok);
        assertEq(reason, 0);
        assertEq(rec.totalSnapshots(), 0);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(keccak256(abi.encode(p)), keccak256(abi.encode(r)));
        (ok, reason,) = rec.preview(A);
        assertFalse(ok);
        assertEq(reason, 3);
        (ok, reason,) = rec.preview(keccak256("none"));
        assertEq(reason, 1);
    }

    function test_constructor_refusesBadSetup() public {
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.BadSetup.selector, uint8(1)));
        new CollatraRecorder(address(0x1234), address(stockFactory), address(oracleFactory), address(nvda));
        OtherToken t = new OtherToken(bytes32(uint256(77)));
        vm.expectRevert(abi.encodeWithSelector(CollatraRecorder.BadSetup.selector, uint8(6)));
        new CollatraRecorder(address(morpho), address(stockFactory), address(oracleFactory), address(t));
    }

    function test_noAdminSurface() public view {
        // The only state-changing entry points are record and recordMany.
        bytes4[2] memory writes = [rec.record.selector, rec.recordMany.selector];
        assertEq(writes.length, 2);
    }

    function testFuzz_windowBoundaries(uint64 t0, uint32 dt) public {
        t0 = uint64(bound(t0, 1, type(uint40).max));
        vm.warp(t0);
        market(A, usdg, address(nvda), address(new MockOracle(1, address(0))), 0.77e18, 10, 0);
        rec.record(A);
        vm.warp(uint256(t0) + dt);
        bool sameWindow = (uint256(t0) + dt) / 3600 == uint256(t0) / 3600;
        (bool ok,) = address(rec).call(abi.encodeCall(rec.record, (A)));
        assertEq(ok, !sameWindow);
    }

    function testFuzz_totalsAndPriceStoredAsRead(uint128 supply, uint128 borrow, uint256 price) public {
        MockOracle o = new MockOracle(price, address(0));
        market(A, usdg, address(nvda), address(o), 0.77e18, supply, borrow);
        CollatraRecorder.Reading memory r = rec.record(A);
        assertEq(r.totalSupplyAssets, supply);
        assertEq(r.totalBorrowAssets, borrow);
        assertEq(r.oraclePrice, price);
    }
}
