// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import { Test } from "forge-std/Test.sol";
import { Immutable } from "../contracts/Immutable.sol";
import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";

contract ImmutableTest is Test {
    Immutable private collection;
    address private owner = makeAddr("owner");
    address private collector = makeAddr("collector");
    address private stranger = makeAddr("stranger");
    bytes32 private constant HASH_ONE =
        0xaa85179cda0237525b9dca997987c13e80071080f6acfbfec9973392571630f7;

    function setUp() public {
        collection = new Immutable("IMMT", "ar://collection-metadata", owner);
    }

    function test_ConstructorSetsFixedCollectionIdentity() public view {
        assertEq(collection.name(), "Immutable");
        assertEq(collection.symbol(), "IMMT");
        assertEq(collection.contractURI(), "ar://collection-metadata");
        assertEq(collection.owner(), owner);
        assertEq(collection.nextTokenId(), 1);
        assertTrue(collection.supportsInterface(0x80ac58cd)); // ERC-721
        assertTrue(collection.supportsInterface(0x5b5e139f)); // ERC-721 metadata
        assertFalse(collection.supportsInterface(0x780e9d63)); // ERC-721 enumerable
    }

    function test_OwnerMintsPermanentOneOfOne() public {
        vm.prank(owner);
        uint256 tokenId = collection.mint(collector, "ar://metadata-one", HASH_ONE);

        assertEq(tokenId, 1);
        assertEq(collection.ownerOf(1), collector);
        assertEq(collection.tokenURI(1), "ar://metadata-one");
        assertEq(collection.tokenIdForArtworkHash(HASH_ONE), 1);
        assertEq(collection.nextTokenId(), 2);
    }

    function test_OnlyOwnerCanMint() public {
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger)
        );
        collection.mint(stranger, "ar://metadata", HASH_ONE);
    }

    function test_DuplicateArtworkHashIsRejected() public {
        vm.startPrank(owner);
        collection.mint(collector, "ar://metadata-one", HASH_ONE);
        vm.expectRevert(
            abi.encodeWithSelector(Immutable.ArtworkAlreadyMinted.selector, HASH_ONE, 1)
        );
        collection.mint(collector, "ar://metadata-two", HASH_ONE);
        vm.stopPrank();
    }

    function test_EmptyInputsAreRejected() public {
        vm.startPrank(owner);
        vm.expectRevert(Immutable.EmptyMetadataURI.selector);
        collection.mint(collector, "", HASH_ONE);
        vm.expectRevert(Immutable.EmptyArtworkHash.selector);
        collection.mint(collector, "ar://metadata", bytes32(0));
        vm.stopPrank();
    }

    function test_TokenIdsAdvanceForFutureAdditions() public {
        vm.startPrank(owner);
        assertEq(collection.mint(collector, "ar://one", HASH_ONE), 1);
        assertEq(collection.mint(collector, "ar://two", sha256("artwork-two")), 2);
        vm.stopPrank();
    }

    function test_OwnershipTransferRequiresAcceptance() public {
        address hardwareWallet = makeAddr("hardwareWallet");
        vm.prank(owner);
        collection.transferOwnership(hardwareWallet);
        assertEq(collection.owner(), owner);
        assertEq(collection.pendingOwner(), hardwareWallet);

        vm.prank(hardwareWallet);
        collection.acceptOwnership();
        assertEq(collection.owner(), hardwareWallet);
    }

    function test_RoyaltyInterfaceIsNotSupported() public view {
        assertFalse(collection.supportsInterface(0x2a55205a));
    }

    function test_MetadataHasNoExternalMutationPath() public {
        vm.prank(owner);
        collection.mint(collector, "ar://metadata-one", HASH_ONE);

        vm.prank(owner);
        (bool tokenUpdateSucceeded,) = address(collection)
            .call(abi.encodeWithSignature("setTokenURI(uint256,string)", 1, "ar://replacement"));
        vm.prank(owner);
        (bool collectionUpdateSucceeded,) = address(collection)
            .call(abi.encodeWithSignature("setContractURI(string)", "ar://replacement"));

        assertFalse(tokenUpdateSucceeded);
        assertFalse(collectionUpdateSucceeded);
        assertEq(collection.tokenURI(1), "ar://metadata-one");
        assertEq(collection.contractURI(), "ar://collection-metadata");
    }

    function test_ContractDoesNotAcceptEther() public {
        vm.deal(owner, 1 ether);
        vm.prank(owner);
        (bool succeeded,) = address(collection).call{ value: 1 wei }("");
        assertFalse(succeeded);
        assertEq(address(collection).balance, 0);
    }
}
