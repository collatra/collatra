// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CollatraBase} from "./CollatraBase.sol";
import {CollatraRecorder} from "../src/CollatraRecorder.sol";
import "./mocks/Mocks.sol";

contract Handler {
    CollatraRecorder public rec;
    bytes32[] public ids;
    uint256 public calls;
    address constant VM = address(uint160(uint256(keccak256("hevm cheat code"))));

    constructor(CollatraRecorder r, bytes32[] memory i) {
        rec = r;
        ids = i;
    }

    function record(uint256 k) external {
        try rec.record(ids[k % ids.length]) {
            calls++;
        } catch {}
    }

    function recordMany(uint256 seed) external {
        bytes32[] memory pick = new bytes32[](3);
        for (uint256 i; i < 3; i++) pick[i] = ids[(seed >> (i * 8)) % ids.length];
        calls += rec.recordMany(pick);
    }

    function warp(uint32 dt) external {
        (bool ok,) = VM.call(abi.encodeWithSignature("warp(uint256)", block.timestamp + (dt % 7200)));
        ok;
    }
}

contract CollatraInvariantTest is CollatraBase {
    Handler h;
    bytes32[] ids;

    function setUp() public override {
        super.setUp();
        OtherToken t = new OtherToken(bytes32(uint256(5)));
        for (uint256 i; i < 6; i++) {
            bytes32 id = keccak256(abi.encode(i));
            address coll = i == 5 ? address(t) : (i % 2 == 0 ? address(nvda) : address(tsla));
            address oracle = i == 3 ? address(new RevertingOracle()) : address(new MockOracle(1e24 + i, address(0)));
            market(id, usdg, coll, oracle, 0.77e18, uint128(1000 + i), uint128(i));
            ids.push(id);
        }
        ids.push(keccak256("unknown"));
        h = new Handler(rec, ids);
        targetContract(address(h));
    }

    function invariant_totalEqualsSumOfMarkets() public view {
        uint256 sum;
        for (uint256 i; i < ids.length; i++) sum += rec.snapshotCount(ids[i]);
        assertEq(sum, rec.totalSnapshots());
        assertEq(sum, h.calls());
    }

    function invariant_neverAheadOfCurrentWindow() public view {
        for (uint256 i; i < ids.length; i++) assertLe(rec.lastWindow(ids[i]), block.timestamp / 3600 + 1);
    }

    function invariant_nonStockAndUnknownNeverRecorded() public view {
        assertEq(rec.snapshotCount(ids[5]), 0);
        assertEq(rec.snapshotCount(ids[6]), 0);
    }
}
