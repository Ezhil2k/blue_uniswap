pragma solidity 0.6.6;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TOK1 is ERC20 {
    constructor(uint256 initialSupply) public ERC20("TOK1", "TOK1") {
        _mint(msg.sender, initialSupply * (10 ** uint256(decimals())));
    }
}
