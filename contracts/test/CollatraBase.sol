// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {CollatraRecorder} from "../src/CollatraRecorder.sol";
import "./mocks/Mocks.sol";

abstract contract CollatraBase is Test {
    MockMorpho morpho;
    MockStockFactory stockFactory;
    MockOracleFactory oracleFactory;
    MockStockToken nvda;
    MockStockToken tsla;
    CollatraRecorder rec;
    address usdg = address(0xD011A5);
    address weth = address(0x0E7);
    address irm = address(0x1235);

    function setUp() public virtual {
        vm.warp(1_797_000_000);
        morpho = new MockMorpho();
        stockFactory = new MockStockFactory();
        oracleFactory = new MockOracleFactory();
        nvda = new MockStockToken(bytes32(uint256(1)));
        tsla = new MockStockToken(bytes32(uint256(2)));
        stockFactory.set(bytes32(uint256(1)), address(nvda));
        stockFactory.set(bytes32(uint256(2)), address(tsla));
        rec = new CollatraRecorder(address(morpho), address(stockFactory), address(oracleFactory), address(nvda));
    }

    function market(bytes32 id, address loan, address coll, address oracle, uint256 lltv, uint128 supply, uint128 borrow) internal {
        morpho.create(id, MockMorpho.Params(loan, coll, oracle, irm, lltv), supply, borrow);
    }

    /// A factory oracle over a feed, priced like an 18-decimal stock against 6-decimal USDG (scale 1e36 * 1e6 / 1e18).
    function factoryOracle(int256 answer, uint256 price) internal returns (MockOracle o, MockFeed f) {
        f = new MockFeed();
        f.set(answer, block.timestamp - 60);
        o = new MockOracle(price, address(f));
        oracleFactory.set(address(o), true);
    }
}
