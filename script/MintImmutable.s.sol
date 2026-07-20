// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import { Script } from "forge-std/Script.sol";
import { Immutable } from "../contracts/Immutable.sol";

contract MintImmutable is Script {
    function run() external returns (uint256 tokenId) {
        Immutable collection = Immutable(vm.envAddress("IMMUTABLE_CONTRACT"));
        address recipient = vm.envAddress("MINT_RECIPIENT");
        string memory metadataURI = vm.envString("TOKEN_METADATA_URI");
        bytes32 artworkHash = vm.envBytes32("ARTWORK_SHA256");

        vm.startBroadcast();
        tokenId = collection.mint(recipient, metadataURI, artworkHash);
        vm.stopBroadcast();
    }
}

