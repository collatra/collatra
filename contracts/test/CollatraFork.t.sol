// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, console2} from "forge-std/Test.sol";
import {CollatraRecorder} from "../src/CollatraRecorder.sol";

/// Runs against Robinhood Chain mainnet state. Skipped unless COLLATRA_FORK_URL is set, e.g.
///   node scripts/rpc-relay.mjs 7223 &   COLLATRA_FORK_URL=http://127.0.0.1:7223 forge test --match-contract Fork --evm-version cancun -vv
/// Market ids and addresses were read from the chain on 14 Dec 2026 (referensi/REVIEW.txt).
contract CollatraForkTest is Test {
    address constant MORPHO = 0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010;
    address constant STOCK_FACTORY = 0x4783C67b63dE2B358Ac5951a7D41F47A38F3C046;
    address constant ORACLE_FACTORY = 0xB7c16F6F8cF531447Bf27Ca7220f981E79C9cdF2;
    address constant NVDA = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant NVDA_FEED = 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15;
    // Chainlink's second (SVR) proxy for the same NVDA / USD feed, listed as secondaryProxyAddress in Chainlink's directory.
    address constant NVDA_FEED_SVR = 0xCF169363636D73dbBf77733629CB38919d14232d;

    // NVDA / USDG, LLTV 62.5%, oracle from Morpho's Chainlink oracle factory over the NVDA / USD feed (SVR proxy).
    bytes32 constant NVDA_FACTORY_MARKET = 0xf5ff7d546af5e72f3912d2aa723088fd0bf66fddc158714995637714d9db6e4c;
    // NVDA / USDG, LLTV 62.5%, factory oracle over the NVDA / USD standard proxy.
    bytes32 constant NVDA_PRIMARY_FEED_MARKET = 0x66306c087add8907752320b309934abcc354d21626de8115c79df49d9c214edc;
    // SPCX / USDG, LLTV 62.5%, an oracle that did not come from the factory (custom code).
    bytes32 constant SPCX_CUSTOM_MARKET = 0x9b4b47cdf7e295341c6c6cdfd3efb9805c4a5b3d580dba0c0c39d3a4232b297b;
    // NVDA / USDG market whose oracle reverts on price().
    bytes32 constant NVDA_REVERTING = 0x3ce44383b860237d3a78a88caf9edcbec36b040d7be2998ef8222eec8719bd48;
    // A market with no collateral token (idle market): not a stock market.
    bytes32 constant NOT_STOCK = 0xfe1d7da2fbde85b1fee120c88df3e6b55164a2442dab97486d3d4f719a5ff1fb;

    CollatraRecorder rec;
    bool on;

    function setUp() public {
        string memory url = vm.envOr("COLLATRA_FORK_URL", string(""));
        if (bytes(url).length == 0) return;
        vm.createSelectFork(url);
        on = true;
        rec = new CollatraRecorder(MORPHO, STOCK_FACTORY, ORACLE_FACTORY, NVDA);
    }

    function test_fork_stockTokenRule() public view {
        if (!on) return;
        assertTrue(rec.isStockToken(NVDA));
        assertFalse(rec.isStockToken(USDG));
    }

    function test_fork_factoryOracleMarket() public {
        if (!on) return;
        uint256 g = gasleft();
        CollatraRecorder.Reading memory r = rec.record(NVDA_FACTORY_MARKET);
        console2.log("record gas (factory oracle, cold)", g - gasleft());
        assertEq(r.collateralToken, NVDA);
        assertEq(r.loanToken, USDG);
        assertEq(r.flags, 7);
        assertEq(r.baseFeed, NVDA_FEED_SVR);
        assertGt(r.feedAnswer, 0);
        assertGt(r.oraclePrice, 0);
        // Oracle price per whole NVDA token in USDG units: price * 1e18 / 1e36 (6-decimal USDG) vs the 8-decimal feed.
        uint256 usdg6 = r.oraclePrice / 1e18;
        uint256 feed6 = uint256(r.feedAnswer) / 100;
        assertApproxEqRel(usdg6, feed6, 0.01e18);
    }

    function test_fork_primaryFeedMarket() public {
        if (!on) return;
        CollatraRecorder.Reading memory r = rec.record(NVDA_PRIMARY_FEED_MARKET);
        assertEq(r.flags, 7);
        assertEq(r.baseFeed, NVDA_FEED);
    }

    function test_fork_customOracleMarket() public {
        if (!on) return;
        uint256 g = gasleft();
        CollatraRecorder.Reading memory r = rec.record(SPCX_CUSTOM_MARKET);
        console2.log("record gas (custom oracle, cold)", g - gasleft());
        assertEq(r.flags & 2, 0, "not from the factory");
        assertEq(r.flags & 1, 1, "answers a price");
        assertGt(r.totalBorrowAssets, 0);
    }

    function test_fork_revertingOracle() public {
        if (!on) return;
        CollatraRecorder.Reading memory r = rec.record(NVDA_REVERTING);
        assertEq(r.flags & 1, 0);
        assertEq(r.oraclePrice, 0);
    }

    function test_fork_notStockMarket() public {
        if (!on) return;
        vm.expectRevert();
        rec.record(NOT_STOCK);
    }

    function test_fork_recordManyGas() public {
        if (!on) return;
        bytes32[] memory ids = new bytes32[](3);
        ids[0] = NVDA_FACTORY_MARKET;
        ids[1] = SPCX_CUSTOM_MARKET;
        ids[2] = NVDA_REVERTING;
        uint256 g = gasleft();
        assertEq(rec.recordMany(ids), 3);
        console2.log("recordMany(3) gas", g - gasleft());
        assertEq(rec.recordMany(ids), 0);
    }
}
