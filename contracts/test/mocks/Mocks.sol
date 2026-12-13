// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Test doubles for CollatraRecorder. Each mirrors only the function shapes the recorder reads.

contract MockMorpho {
    struct Params {
        address loanToken;
        address collateralToken;
        address oracle;
        address irm;
        uint256 lltv;
    }
    struct State {
        uint128 totalSupplyAssets;
        uint128 totalSupplyShares;
        uint128 totalBorrowAssets;
        uint128 totalBorrowShares;
        uint128 lastUpdate;
        uint128 fee;
    }
    mapping(bytes32 => Params) internal p;
    mapping(bytes32 => State) internal s;

    function create(bytes32 id, Params memory params, uint128 supply, uint128 borrow) external {
        p[id] = params;
        s[id] = State(supply, supply, borrow, borrow, uint128(block.timestamp == 0 ? 1 : block.timestamp), 0);
    }

    function setTotals(bytes32 id, uint128 supply, uint128 borrow) external {
        s[id].totalSupplyAssets = supply;
        s[id].totalBorrowAssets = borrow;
    }

    function idToMarketParams(bytes32 id) external view returns (address, address, address, address, uint256) {
        Params memory x = p[id];
        return (x.loanToken, x.collateralToken, x.oracle, x.irm, x.lltv);
    }

    function market(bytes32 id) external view returns (uint128, uint128, uint128, uint128, uint128, uint128) {
        State memory x = s[id];
        return (x.totalSupplyAssets, x.totalSupplyShares, x.totalBorrowAssets, x.totalBorrowShares, x.lastUpdate, x.fee);
    }
}

/// Every instance shares one runtime code, like the beacon proxies of real stock tokens.
contract MockStockToken {
    bytes32 public uid;

    constructor(bytes32 u) {
        uid = u;
    }
}

/// Same shape as a stock token but different code: never official.
contract OtherToken {
    bytes32 public uid;
    uint256 public extra = 1;

    constructor(bytes32 u) {
        uid = u;
    }
}

contract MockStockFactory {
    mapping(bytes32 => address) public tokenAddress;

    function set(bytes32 uid, address token) external {
        tokenAddress[uid] = token;
    }
}

contract MockOracleFactory {
    mapping(address => bool) public isMorphoChainlinkOracleV2;

    function set(address oracle, bool v) external {
        isMorphoChainlinkOracleV2[oracle] = v;
    }
}

contract MockFeed {
    int256 public answer;
    uint256 public updatedAt;
    bool public broken;

    function set(int256 a, uint256 t) external {
        answer = a;
        updatedAt = t;
    }

    function breakIt() external {
        broken = true;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        require(!broken, "feed down");
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

/// A factory-style oracle: price() plus BASE_FEED_1().
contract MockOracle {
    uint256 public price;
    address public BASE_FEED_1;

    constructor(uint256 p, address feed) {
        price = p;
        BASE_FEED_1 = feed;
    }

    function setPrice(uint256 p) external {
        price = p;
    }
}

contract RevertingOracle {
    function price() external pure returns (uint256) {
        revert("no price");
    }
}

contract ShortOracle {
    fallback() external {
        assembly {
            mstore(0, 7)
            return(0, 16)
        }
    }
}

contract GasBurnerOracle {
    function price() external view returns (uint256 x) {
        for (;;) x += block.timestamp; // never returns: spends its whole gas cap
    }
}

/// Answers with a huge return buffer (a "return bomb"); the recorder must copy only one word.
contract BombOracle {
    fallback() external {
        assembly {
            mstore(0, 42)
            return(0, 200000)
        }
    }
}
