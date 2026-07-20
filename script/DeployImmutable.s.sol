// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import { Script } from "forge-std/Script.sol";
import { Immutable } from "../contracts/Immutable.sol";

contract DeployImmutable is Script {
    function run() external returns (Immutable collection) {
        string memory symbol = vm.envString("IMMUTABLE_SYMBOL");
        string memory collectionURI = vm.envString("COLLECTION_METADATA_URI");
        address initialOwner = vm.envAddress("INITIAL_OWNER");

        vm.startBroadcast();
        collection = new Immutable(symbol, collectionURI, initialOwner);
        vm.stopBroadcast();
    }
}

