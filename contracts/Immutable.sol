// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";
import { Ownable2Step } from "@openzeppelin/contracts/access/Ownable2Step.sol";
import { ERC721 } from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {
    ERC721URIStorage
} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";

/// @title Immutable
/// @notice A deliberately small, owner-minted collection of individually authored 1/1 works.
/// @dev Token and collection metadata URIs have no update functions. No royalty interface exists.
contract Immutable is ERC721URIStorage, Ownable2Step {
    error EmptyArtworkHash();
    error EmptyMetadataURI();
    error ArtworkAlreadyMinted(bytes32 artworkHash, uint256 tokenId);

    uint256 private _nextTokenId = 1;
    string private _collectionMetadataURI;

    /// @notice Maps a declared SHA-256 artwork digest to its token ID; zero means unused.
    mapping(bytes32 artworkHash => uint256 tokenId) public tokenIdForArtworkHash;

    constructor(string memory symbol_, string memory collectionMetadataURI_, address initialOwner)
        ERC721("Immutable", symbol_)
        Ownable(initialOwner)
    {
        if (bytes(collectionMetadataURI_).length == 0) revert EmptyMetadataURI();
        _collectionMetadataURI = collectionMetadataURI_;
    }

    /// @notice Mints one work and permanently assigns its metadata URI and declared artwork hash.
    function mint(address to, string calldata metadataURI_, bytes32 artworkHash)
        external
        onlyOwner
        returns (uint256 tokenId)
    {
        if (bytes(metadataURI_).length == 0) revert EmptyMetadataURI();
        if (artworkHash == bytes32(0)) revert EmptyArtworkHash();

        uint256 existingTokenId = tokenIdForArtworkHash[artworkHash];
        if (existingTokenId != 0) revert ArtworkAlreadyMinted(artworkHash, existingTokenId);

        tokenId = _nextTokenId++;
        tokenIdForArtworkHash[artworkHash] = tokenId;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, metadataURI_);
    }

    /// @notice Returns fixed collection-level metadata for OpenSea and other indexers.
    function contractURI() external view returns (string memory) {
        return _collectionMetadataURI;
    }

    function nextTokenId() external view returns (uint256) {
        return _nextTokenId;
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}

