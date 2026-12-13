// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice The parts of Morpho Blue this recorder reads.
interface IMorphoBlueReads {
    function idToMarketParams(bytes32 id)
        external
        view
        returns (address loanToken, address collateralToken, address oracle, address irm, uint256 lltv);

    function market(bytes32 id)
        external
        view
        returns (
            uint128 totalSupplyAssets,
            uint128 totalSupplyShares,
            uint128 totalBorrowAssets,
            uint128 totalBorrowShares,
            uint128 lastUpdate,
            uint128 fee
        );
}

/**
 * @title CollatraRecorder
 * @notice Writes a public, timestamped snapshot of a Morpho Blue lending market whose collateral is an official Robinhood
 *         stock token: the market's parameters, its supplied and borrowed totals, the price its oracle returns right now,
 *         and, when the oracle comes from Morpho's Chainlink oracle factory, the base feed it reads and that feed's answer.
 *
 * Anyone may record any such market, at most once per market per one-hour window (UTC hours of block time). Nothing here
 * holds funds, takes a fee, ranks or recommends a market. There is no owner, no admin, no pause and no upgrade.
 *
 * Every outside read (stock token, token factory, oracle, oracle factory, feed) is a staticcall with a fixed gas cap and
 * at most 32 bytes (or one latestRoundData answer) copied back. Before each of those calls the recorder checks that the
 * full cap is still available, so a caller cannot starve a read on purpose and get a false "oracle failed" on record.
 *
 * Note for Robinhood Chain (Arbitrum Nitro): block.number inside the EVM is the parent chain's block. The snapshot keeps
 * block.timestamp; the log's own block number is the Robinhood Chain block.
 */
contract CollatraRecorder {
    /// @notice Length of one recording window, in seconds of block time.
    uint256 public constant WINDOW = 1 hours;
    /// @notice Gas cap for oracle.price().
    uint256 public constant ORACLE_GAS = 300_000;
    /// @notice Gas cap for each other outside read.
    uint256 public constant READ_GAS = 60_000;
    /// @notice Most markets one recordMany call takes.
    uint256 public constant MAX_BATCH = 64;

    /// @notice Bits in Reading.flags.
    uint8 public constant PRICE_OK = 1; // oracle.price() answered with 32 bytes
    uint8 public constant FACTORY_ORACLE = 2; // Morpho's Chainlink oracle factory says it created this oracle
    uint8 public constant FEED_OK = 4; // that oracle's BASE_FEED_1 answered latestRoundData()

    IMorphoBlueReads public immutable MORPHO;
    /// @notice Robinhood's stock-token factory: tokenAddress(uid) names the token it deployed for that uid.
    address public immutable STOCK_FACTORY;
    /// @notice Morpho's MorphoChainlinkOracleV2 factory (isMorphoChainlinkOracleV2(address)).
    address public immutable ORACLE_FACTORY;
    /// @notice Runtime code hash shared by every official stock token (a beacon proxy), read from a reference token at deploy.
    bytes32 public immutable STOCK_CODEHASH;

    /// @notice Window index + 1 of the last snapshot per market (0 = never recorded).
    mapping(bytes32 id => uint256) public lastWindow;
    /// @notice Snapshots recorded per market.
    mapping(bytes32 id => uint256) public snapshotCount;
    /// @notice Snapshots recorded in total.
    uint256 public totalSnapshots;

    struct Reading {
        address loanToken;
        address collateralToken;
        address oracle;
        address irm;
        uint256 lltv;
        uint256 totalSupplyAssets;
        uint256 totalBorrowAssets;
        uint256 lastUpdate;
        uint256 oraclePrice; // 0 when price() did not answer
        uint8 flags;
        address baseFeed; // BASE_FEED_1 of a factory oracle, else zero
        int256 feedAnswer;
        uint256 feedUpdatedAt;
    }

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

    /// @notice Emitted with a Snapshot when the oracle is a factory oracle with a base feed.
    event FeedRead(bytes32 indexed id, address indexed feed, int256 answer, uint256 updatedAt);

    error BadSetup(uint8 reason);
    error UnknownMarket(bytes32 id);
    error NotStockCollateral(address collateralToken);
    error AlreadyRecorded(bytes32 id, uint256 nextAt);
    error NotEnoughGas();
    error BatchTooLarge();

    // Reasons for skipping a market in recordMany (also the reason codes of BadSetup at deploy).
    uint8 internal constant OK = 0;
    uint8 internal constant SKIP_UNKNOWN = 1;
    uint8 internal constant SKIP_NOT_STOCK = 2;
    uint8 internal constant SKIP_RECORDED = 3;

    constructor(address morpho, address stockFactory, address oracleFactory, address referenceStockToken) {
        if (morpho.code.length == 0) revert BadSetup(1);
        if (stockFactory.code.length == 0) revert BadSetup(2);
        if (oracleFactory.code.length == 0) revert BadSetup(3);
        if (referenceStockToken.code.length == 0) revert BadSetup(4);
        MORPHO = IMorphoBlueReads(morpho);
        STOCK_FACTORY = stockFactory;
        ORACLE_FACTORY = oracleFactory;
        STOCK_CODEHASH = referenceStockToken.codehash;
        // The reference token must be the factory's own token for its uid, so the code hash is taken from a real one.
        (bool ok, uint256 uid) = _readWord(referenceStockToken, abi.encodeWithSelector(0xf514ce36), READ_GAS); // uid()
        if (!ok) revert BadSetup(5);
        (bool fok, uint256 named) = _readWord(stockFactory, abi.encodeWithSelector(0x97bb3ce9, bytes32(uid)), READ_GAS); // tokenAddress(bytes32)
        if (!fok || named != uint256(uint160(referenceStockToken))) revert BadSetup(6);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Writes
    // ------------------------------------------------------------------------------------------------------------------

    /// @notice Records one market now. Reverts when the market does not exist, its collateral is not an official stock
    ///         token, or it was already recorded in the current window.
    function record(bytes32 id) external returns (Reading memory r) {
        uint8 status;
        (status, r) = _check(id);
        if (status == SKIP_UNKNOWN) revert UnknownMarket(id);
        if (status == SKIP_NOT_STOCK) revert NotStockCollateral(r.collateralToken);
        if (status == SKIP_RECORDED) revert AlreadyRecorded(id, nextRecordAt(id));
        _readPrices(r);
        _store(id, r);
    }

    /// @notice Records each listed market that can be recorded now and skips the rest; returns how many were recorded.
    function recordMany(bytes32[] calldata ids) external returns (uint256 recorded) {
        if (ids.length > MAX_BATCH) revert BatchTooLarge();
        for (uint256 i; i < ids.length; ++i) {
            (uint8 status, Reading memory r) = _check(ids[i]);
            if (status != OK) continue;
            _readPrices(r);
            _store(ids[i], r);
            ++recorded;
        }
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------------------------------------------------------

    /// @notice What record(id) would write now, without writing (an eth_call dry run). `recordable` is false with the
    ///         reason code: 1 unknown market, 2 collateral is not an official stock token, 3 already recorded this window.
    function preview(bytes32 id) external view returns (bool recordable, uint8 reason, Reading memory r) {
        (reason, r) = _check(id);
        if (reason != SKIP_UNKNOWN && reason != SKIP_NOT_STOCK) _readPrices(r);
        recordable = reason == OK;
    }

    /// @notice First block timestamp at which `id` can be recorded again (now when it can be recorded now).
    function nextRecordAt(bytes32 id) public view returns (uint256) {
        uint256 w = lastWindow[id];
        uint256 current = block.timestamp / WINDOW + 1;
        if (w < current) return block.timestamp;
        return w * WINDOW;
    }

    /// @notice True when `token` is an official Robinhood stock token: the beacon-proxy code hash of the reference token and
    ///         Robinhood's factory naming it for its own uid.
    function isStockToken(address token) public view returns (bool) {
        if (token.code.length == 0 || token.codehash != STOCK_CODEHASH) return false;
        (bool ok, uint256 uid) = _readWord(token, abi.encodeWithSelector(0xf514ce36), READ_GAS);
        if (!ok) return false;
        (bool fok, uint256 named) = _readWord(STOCK_FACTORY, abi.encodeWithSelector(0x97bb3ce9, bytes32(uid)), READ_GAS);
        return fok && named == uint256(uint160(token));
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------------------------------------------------------

    function _check(bytes32 id) internal view returns (uint8 status, Reading memory r) {
        (r.loanToken, r.collateralToken, r.oracle, r.irm, r.lltv) = MORPHO.idToMarketParams(id);
        (uint128 supplyAssets,, uint128 borrowAssets,, uint128 lastUpdate,) = MORPHO.market(id);
        // Morpho sets lastUpdate when a market is created; an id it never saw reads all zero.
        if (lastUpdate == 0) return (SKIP_UNKNOWN, r);
        r.totalSupplyAssets = supplyAssets;
        r.totalBorrowAssets = borrowAssets;
        r.lastUpdate = lastUpdate;
        if (!isStockToken(r.collateralToken)) return (SKIP_NOT_STOCK, r);
        if (lastWindow[id] == block.timestamp / WINDOW + 1) return (SKIP_RECORDED, r);
        return (OK, r);
    }

    function _readPrices(Reading memory r) internal view {
        (bool ok, uint256 p) = _readWord(r.oracle, abi.encodeWithSelector(0xa035b1fe), ORACLE_GAS); // price()
        if (ok) {
            r.oraclePrice = p;
            r.flags |= PRICE_OK;
        }
        (bool fok, uint256 isFactory) =
            _readWord(ORACLE_FACTORY, abi.encodeWithSelector(0x4cf4a264, r.oracle), READ_GAS); // isMorphoChainlinkOracleV2
        if (!fok || isFactory != 1) return;
        r.flags |= FACTORY_ORACLE;
        (bool bok, uint256 feed) = _readWord(r.oracle, abi.encodeWithSelector(0xf50a4718), READ_GAS); // BASE_FEED_1()
        if (!bok || feed == 0 || feed > type(uint160).max) return;
        r.baseFeed = address(uint160(feed));
        (bool rok, int256 answer, uint256 updatedAt) = _readRound(r.baseFeed);
        if (rok) {
            r.feedAnswer = answer;
            r.feedUpdatedAt = updatedAt;
            r.flags |= FEED_OK;
        }
    }

    function _store(bytes32 id, Reading memory r) internal {
        lastWindow[id] = block.timestamp / WINDOW + 1;
        unchecked {
            ++snapshotCount[id];
            ++totalSnapshots;
        }
        emit Snapshot(
            id,
            r.collateralToken,
            r.loanToken,
            r.oracle,
            r.lltv,
            r.totalSupplyAssets,
            r.totalBorrowAssets,
            r.oraclePrice,
            r.flags,
            uint64(r.lastUpdate),
            uint64(block.timestamp),
            msg.sender
        );
        if (r.baseFeed != address(0)) emit FeedRead(id, r.baseFeed, r.feedAnswer, r.feedUpdatedAt);
    }

    /// @dev Static call with a gas cap; true only with at least 32 bytes back. Only the first word is copied.
    function _readWord(address target, bytes memory data, uint256 gasCap) internal view returns (bool ok, uint256 word) {
        if (target.code.length == 0) return (false, 0);
        // The callee must get its whole cap (EIP-150 keeps 1/64 back), or the caller could force a failure on record.
        if (gasleft() < gasCap + gasCap / 63 + 5_000) revert NotEnoughGas();
        assembly ("memory-safe") {
            let success := staticcall(gasCap, target, add(data, 0x20), mload(data), 0, 0)
            if and(success, iszero(lt(returndatasize(), 32))) {
                let ptr := mload(0x40)
                returndatacopy(ptr, 0, 32)
                word := mload(ptr)
                ok := 1
            }
        }
    }

    /// @dev latestRoundData() of a Chainlink-style feed: (roundId, answer, startedAt, updatedAt, answeredInRound).
    function _readRound(address feed) internal view returns (bool ok, int256 answer, uint256 updatedAt) {
        if (feed.code.length == 0) return (false, 0, 0);
        uint256 cap = READ_GAS;
        if (gasleft() < cap + cap / 63 + 5_000) revert NotEnoughGas();
        assembly ("memory-safe") {
            let ptr := mload(0x40)
            mstore(ptr, shl(224, 0xfeaf968c))
            let success := staticcall(cap, feed, ptr, 4, 0, 0)
            if and(success, iszero(lt(returndatasize(), 160))) {
                returndatacopy(ptr, 0, 160)
                answer := mload(add(ptr, 0x20))
                updatedAt := mload(add(ptr, 0x60))
                ok := 1
            }
        }
    }
}
