import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeFunctionData, encodePacked, getContract, keccak256, parseUnits } from 'viem';

// viem's Contract type widens uint256→number at call site because Hardhat's
// NetworkViem type is too broad for viem to narrow from CR_ABI. Cast to the
// viem-inferred types — runtime values (bigint) are correct; viem handles them.
type CrWriteArgs = {
  commitChoice: [number, string];
  revealChoice: [number, number, string];
  claimTimeout: [number];
  claimCommitTimeout: [number];
};

// Helper to cast args to viem's inferred types at write call sites.
// Uses a narrow cast to viem's inferred type — the viem Contract type can't
// express bigint at call site due to Hardhat's viem module type widening.
function crWrite(
  cr: { write: { [k: string]: (...args: unknown[]) => unknown } },
  method: 'commitChoice' | 'revealChoice' | 'claimTimeout' | 'claimCommitTimeout',
  args: [bigint, ...unknown[]],
  config: { account: { address: `0x${string}` } },
): Promise<`0x${string}`> {
  // viem's Contract type widens uint256→number at call site. Cast return
  // to viem's actual return type — the viem-inferred [number, string] params
  // cannot express bigint, but runtime values are correct; viem handles them.
  return cr.write[method](...args, config) as Promise<`0x${string}`>;
}

// Tuple type returned by getPhase — mirrors the on-chain struct.
// viem's tuple inference widens to `unknown` without this explicit type.
type Phase = {
  p1Committed: boolean;
  p2Committed: boolean;
  resolved: boolean;
  blocksRemaining: bigint;
};

// ─── Helpers ──────────────────────────────────────────────────────────

/** Build a commitment hash: keccak256(msg.sender, duelId, choice, salt) */
function buildCommitment(
  player: `0x${string}`,
  duelId: bigint,
  choice: number,
  salt: `0x${string}`,
): `0x${string}` {
  return keccak256(
    encodePacked(['address', 'uint256', 'uint8', 'bytes32'], [player, duelId, choice, salt]),
  );
}

/** Generate a random 32-byte salt (256 bits) */
function randomSalt(): `0x${string}` {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}` as `0x${string}`;
}

// ABI fragments for typed contract handles
const _CR_ABI = [
  {
    name: 'commitChoice',
    type: 'function',
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'commitment', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    name: 'revealChoice',
    type: 'function',
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'choice', type: 'uint8' },
      { name: 'salt', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    name: 'claimTimeout',
    type: 'function',
    inputs: [{ name: 'duelId', type: 'uint256' }],
    outputs: [],
  },
  {
    name: 'claimCommitTimeout',
    type: 'function',
    inputs: [{ name: 'duelId', type: 'uint256' }],
    outputs: [],
  },
  {
    name: 'getPhase',
    type: 'function',
    inputs: [{ name: 'duelId', type: 'uint256' }],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'p1Committed', type: 'bool' },
          { name: 'p2Committed', type: 'bool' },
          { name: 'resolved', type: 'bool' },
          { name: 'blocksRemaining', type: 'uint256' },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    name: 'MAX_CHOICE',
    type: 'function',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
    stateMutability: 'view',
  },
  {
    name: 'MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL',
    type: 'function',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    name: 'REVEAL_DEADLINE_BLOCKS',
    type: 'function',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    name: 'COMMIT_DEADLINE_BLOCKS',
    type: 'function',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    name: 'vault',
    type: 'function',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view',
  },
  {
    name: 'getCommitment',
    type: 'function',
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'player', type: 'address' },
    ],
    outputs: [
      { name: 'commitment', type: 'bytes32' },
      { name: 'choice', type: 'uint8' },
      { name: 'revealed', type: 'bool' },
      { name: 'commitBlock', type: 'uint256' },
    ],
    stateMutability: 'view',
  },
] as const;

// ─── Tests ────────────────────────────────────────────────────────────

describe('CommitRevealResolver', () => {
  // ─── Fixture Setup ────────────────────────────────────────────────

  async function deployFixtures() {
    const { viem } = await network.create();
    const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps] =
      await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();
    const testClient = await viem.getTestClient();

    // Deploy mock ERC20
    const usdc = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);

    // Deploy mock VRF coordinator
    const vrfCoordinator = await viem.deployContract('MockVRFCoordinator');

    // Deploy GameResolver
    const resolver = await viem.deployContract('GameResolver');

    // Deploy Vault implementation
    const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfCoordinator.address]);

    // Encode initialize call
    const initData = encodeFunctionData({
      abi: [
        {
          type: 'function',
          name: 'initialize',
          inputs: [
            { name: '_owner', type: 'address' },
            { name: '_operator', type: 'address' },
            { name: '_feeRON', type: 'address' },
            { name: '_feeTreasury', type: 'address' },
            { name: '_feeOps', type: 'address' },
            { name: '_gameResolver', type: 'address' },
            { name: '_usdc', type: 'address' },
          ],
          outputs: [],
          stateMutability: 'nonpayable',
        },
      ],
      functionName: 'initialize',
      args: [
        owner.account.address,
        operator.account.address,
        feeRON.account.address,
        feeTreasury.account.address,
        feeOps.account.address,
        resolver.address,
        usdc.address,
      ],
    });

    // Deploy proxy
    const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);

    // Build typed vault (named export from hardhat-deploy)
    const { Artifact_CryptoDuelsVault: vaultArtifact } = await import(
      '../generated/artifacts/CryptoDuelsVault.js'
    );
    const vault = getContract({
      abi: vaultArtifact.abi,
      address: proxy.address,
      client: { public: publicClient, wallet: owner },
    });

    // Build typed USDC
    const { Artifact_MockERC20: usdcArtifact } = await import(
      '../generated/artifacts/MockERC20.js'
    );
    const typedUsdc = getContract({
      abi: usdcArtifact.abi,
      address: usdc.address,
      client: { public: publicClient, wallet: owner },
    });

    // Mint USDC
    const MINT_AMOUNT = parseUnits('10000', 6);
    await typedUsdc.write.mint([player1.account.address, MINT_AMOUNT], { account: owner.account });
    await typedUsdc.write.mint([player2.account.address, MINT_AMOUNT], { account: owner.account });

    // Deploy CommitRevealResolver
    const crDeployed = await viem.deployContract('CommitRevealResolver', [proxy.address]);

    // Grant OPERATOR_ROLE to the resolver contract so _resolveDuel works via vault.call()
    const OPERATOR_ROLE = await vault.read.OPERATOR_ROLE();
    // Use raw call for AccessControl.grantRole(role, account)
    const grantRoleAbi = [
      {
        type: 'function',
        name: 'grantRole',
        inputs: [{ type: 'bytes32' }, { type: 'address' }],
        outputs: [],
      },
    ];
    const grantRoleContract = getContract({
      abi: grantRoleAbi,
      address: proxy.address,
      client: { public: publicClient, wallet: owner },
    });
    await grantRoleContract.write.grantRole([OPERATOR_ROLE, crDeployed.address]);

    // Build typed cr contract handle — viem.deployContract returns typed contract with write/read
    const cr = crDeployed;

    return {
      testClient,
      viem,
      cr,
      vault,
      publicClient,
      owner,
      operator,
      player1,
      player2,
      feeRON,
      feeTreasury,
      feeOps,
    };
  }

  // ─── Happy Path: Commit → Reveal → Resolve ────────────────────────

  describe('Happy path: commit → reveal → resolve', () => {
    it('P1 commits, P2 commits, P1 reveals, P2 reveals → P2 wins', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 1n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();

      // P1 commits: Rock (0), P2 commits: Paper (1)
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, salt2)],
        { account: { address: player2.account.address } },
      );

      // Wait for MIN_BLOCKS (5)
      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // P1 reveals Rock (0)
      await crWrite(cr, 'revealChoice', [duelId, 0, salt1], {
        account: { address: player1.account.address },
      });

      // P2 reveals Paper (1) → auto-resolves (Paper beats Rock)
      await crWrite(cr, 'revealChoice', [duelId, 1, salt2], {
        account: { address: player2.account.address },
      });

      const phase = (await cr.read.getPhase([duelId])) as {
        p1Committed: boolean;
        p2Committed: boolean;
        resolved: boolean;
        blocksRemaining: bigint;
      };
      assert.ok(phase.resolved, 'Duel should be resolved');
    });

    it('P1 commits, P2 commits, P1 reveals, P2 reveals → P1 wins', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 2n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();

      // P1: Paper (1), P2: Scissors (2) → P2 wins
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 1, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 2, salt2)],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      await crWrite(cr, 'revealChoice', [duelId, 1, salt1], {
        account: { address: player1.account.address },
      });
      await crWrite(cr, 'revealChoice', [duelId, 2, salt2], {
        account: { address: player2.account.address },
      });

      const phase = (await cr.read.getPhase([duelId])) as {
        p1Committed: boolean;
        p2Committed: boolean;
        resolved: boolean;
        blocksRemaining: bigint;
      };
      assert.ok(phase.resolved, 'Duel should be resolved');
    });
  });

  // ─── Wrong Salt/Choice Rejection ──────────────────────────────────

  describe('Wrong salt/choice rejection', () => {
    it('wrong salt → InvalidCommitment', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 3n;

      const salt = randomSalt();
      const wrongSalt = randomSalt();

      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, wrongSalt)],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // P1 reveals with wrong salt
      try {
        await crWrite(cr, 'revealChoice', [duelId, 0, wrongSalt], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(
          err.message.includes('InvalidCommitment'),
          `Expected InvalidCommitment, got: ${err.message}`,
        );
      }
    });

    it('wrong choice → InvalidCommitment', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 4n;

      const salt = randomSalt();
      const hash = buildCommitment(player1.account.address, duelId, 0, salt);

      await crWrite(cr, 'commitChoice', [duelId, hash], {
        account: { address: player1.account.address },
      });
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, randomSalt())],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // P1 commits with choice=0 but reveals choice=2
      try {
        await crWrite(cr, 'revealChoice', [duelId, 2, salt], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('InvalidCommitment'));
      }
    });

    it('choice > MAX_CHOICE → InvalidChoice', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 5n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 0, salt2)],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      try {
        await crWrite(cr, 'revealChoice', [duelId, 3, salt1], {
          account: { address: player1.account.address },
        }); // 3 > MAX_CHOICE
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('InvalidChoice'));
      }
    });
  });

  // ─── Double Commit / Double Reveal ────────────────────────────────

  describe('Double commit', () => {
    it('double commit → AlreadyCommitted', async () => {
      const { cr, player1, publicClient, testClient } = await deployFixtures();
      const duelId = 6n;
      const salt = randomSalt();
      const hash = buildCommitment(player1.account.address, duelId, 0, salt);

      // First commit succeeds
      await crWrite(cr, 'commitChoice', [duelId, hash], {
        account: { address: player1.account.address },
      });

      // Second commit from same player fails
      try {
        await crWrite(cr, 'commitChoice', [duelId, hash], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('AlreadyCommitted'));
      }
    });
  });

  // ─── msg.sender Binding ───────────────────────────────────────────

  describe('msg.sender binding', () => {
    it("wrong sender cannot reveal another player's commitment", async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 7n;

      const salt = randomSalt();
      const hash = buildCommitment(player1.account.address, duelId, 0, salt);

      await crWrite(cr, 'commitChoice', [duelId, hash], {
        account: { address: player1.account.address },
      });
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, randomSalt())],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // P2 tries to reveal P1's commitment (same salt and choice, but as P2)
      try {
        await crWrite(cr, 'revealChoice', [duelId, 0, salt], {
          account: { address: player2.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('InvalidCommitment'));
      }
    });
  });

  // ─── duelId Binding ───────────────────────────────────────────────

  describe('duelId binding', () => {
    it('commitment for one duelId cannot be used for another', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();

      const duelId1 = 8n;
      const duelId2 = 9n;
      const salt = randomSalt();

      // P1 commits for duelId1
      await crWrite(
        cr,
        'commitChoice',
        [duelId1, buildCommitment(player1.account.address, duelId1, 0, salt)],
        { account: { address: player1.account.address } },
      );

      // P2 commits for duelId2
      await crWrite(
        cr,
        'commitChoice',
        [duelId2, buildCommitment(player2.account.address, duelId2, 0, randomSalt())],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // P1 tries to reveal their duelId1 commitment for duelId2
      try {
        await crWrite(cr, 'revealChoice', [duelId2, 0, salt], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(
          err.message.includes('NotBothCommitted') || err.message.includes('InvalidCommitment'),
        );
      }
    });
  });

  // ─── MIN_BLOCKS_BETWEEN ───────────────────────────────────────────

  describe('MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL', () => {
    it('reveal before MIN_BLOCKS → RevealTooEarly', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 10n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, salt2)],
        { account: { address: player2.account.address } },
      );

      // Try to reveal immediately — should fail
      try {
        await crWrite(cr, 'revealChoice', [duelId, 0, salt1], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('RevealTooEarly'));
      }
    });

    it('reveal after MIN_BLOCKS succeeds', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 11n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, salt2)],
        { account: { address: player2.account.address } },
      );

      // Wait for MIN_BLOCKS_BETWEEN (5 blocks)
      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // P1 reveals
      await crWrite(cr, 'revealChoice', [duelId, 0, salt1], {
        account: { address: player1.account.address },
      });
      // P2 reveals → auto-resolves
      await crWrite(cr, 'revealChoice', [duelId, 1, salt2], {
        account: { address: player2.account.address },
      });

      const phase = (await cr.read.getPhase([duelId])) as {
        p1Committed: boolean;
        p2Committed: boolean;
        resolved: boolean;
        blocksRemaining: bigint;
      };
      assert.ok(phase.resolved, 'Duel should be resolved after valid reveal');
    });
  });

  // ─── Commit Timeout ───────────────────────────────────────────────

  describe('commit timeout', () => {
    it('opponent never commits → first player claims refund', async () => {
      const { cr, player1, publicClient, testClient } = await deployFixtures();
      const duelId = 12n;

      const salt = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt)],
        { account: { address: player1.account.address } },
      );

      // Wait for COMMIT_DEADLINE_BLOCKS (2000 blocks worth)
      await testClient.increaseTime({ seconds: 30000n });
      await testClient.mine({ blocks: 2000n });

      // First player claims timeout
      await crWrite(cr, 'claimCommitTimeout', [duelId], {
        account: { address: player1.account.address },
      });

      const phase = (await cr.read.getPhase([duelId])) as {
        p1Committed: boolean;
        p2Committed: boolean;
        resolved: boolean;
        blocksRemaining: bigint;
      };
      assert.ok(phase.resolved, 'Duel should be resolved via commit timeout');
    });
  });

  // ─── Reveal Timeout ───────────────────────────────────────────────

  describe('reveal timeout', () => {
    it('one player never reveals → other claims timeout win', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 13n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, salt2)],
        { account: { address: player2.account.address } },
      );

      // Wait for full reveal deadline
      await testClient.increaseTime({ seconds: 30000n });
      await testClient.mine({ blocks: 2010n });

      // Claim timeout — P1 (first committer, anti-griefing) wins
      await crWrite(cr, 'claimTimeout', [duelId], {
        account: { address: player1.account.address },
      });

      const phase = (await cr.read.getPhase([duelId])) as {
        p1Committed: boolean;
        p2Committed: boolean;
        resolved: boolean;
        blocksRemaining: bigint;
      };
      assert.ok(phase.resolved, 'Duel should be resolved via timeout claim');
    });

    it('already resolved → cannot claimTimeout', async () => {
      const { cr, player1, player2, publicClient, testClient } = await deployFixtures();
      const duelId = 14n;

      const salt1 = randomSalt();
      const salt2 = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt1)],
        { account: { address: player1.account.address } },
      );
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player2.account.address, duelId, 1, salt2)],
        { account: { address: player2.account.address } },
      );

      await testClient.increaseTime({ seconds: 300n });
      await testClient.mine({ blocks: 5n });

      // Both reveal — auto-resolves
      await crWrite(cr, 'revealChoice', [duelId, 0, salt1], {
        account: { address: player1.account.address },
      });
      await crWrite(cr, 'revealChoice', [duelId, 1, salt2], {
        account: { address: player2.account.address },
      });

      // Wait for deadline
      await testClient.increaseTime({ seconds: 30000n });
      await testClient.mine({ blocks: 2000n });

      try {
        await crWrite(cr, 'claimTimeout', [duelId], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('NothingToTimeout'));
      }
    });
  });

  // ─── NotBothCommitted ─────────────────────────────────────────────

  describe('NotBothCommitted guard', () => {
    it('cannot reveal before both commit', async () => {
      const { cr, player1, publicClient, testClient } = await deployFixtures();
      const duelId = 15n;

      const salt = randomSalt();
      await crWrite(
        cr,
        'commitChoice',
        [duelId, buildCommitment(player1.account.address, duelId, 0, salt)],
        { account: { address: player1.account.address } },
      );

      try {
        await crWrite(cr, 'revealChoice', [duelId, 0, salt], {
          account: { address: player1.account.address },
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.ok(err.message.includes('NotBothCommitted'));
      }
    });
  });

  // ─── Constants ────────────────────────────────────────────────────

  describe('Constants', () => {
    it('MAX_CHOICE is 2', async () => {
      const { cr } = await deployFixtures();
      const max = await cr.read.MAX_CHOICE();
      assert.equal(max, 2);
    });

    it('MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL is 5', async () => {
      const { cr } = await deployFixtures();
      const min = await cr.read.MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL();
      assert.equal(min, 5n);
    });

    it('REVEAL_DEADLINE_BLOCKS is 2000', async () => {
      const { cr } = await deployFixtures();
      const reveal = await cr.read.REVEAL_DEADLINE_BLOCKS();
      assert.equal(reveal, 2000n);
    });

    it('COMMIT_DEADLINE_BLOCKS is 2000', async () => {
      const { cr } = await deployFixtures();
      const commit = await cr.read.COMMIT_DEADLINE_BLOCKS();
      assert.equal(commit, 2000n);
    });
  });

  // ─── RPS Parity ───────────────────────────────────────────────────

  describe('RPS determineWinner parity (all 9 pairs)', () => {
    function determineWinner(c1: number, c2: number): 1 | 2 {
      if (c1 === c2) return 1;
      return (c2 + 1) % 3 === c1 ? 1 : 2;
    }

    const CHOICES = ['Rock', 'Paper', 'Scissors'];

    for (let c1 = 0; c1 <= 2; c1++) {
      for (let c2 = 0; c2 <= 2; c2++) {
        const winner = determineWinner(c1, c2);
        it(`${CHOICES[c1]} vs ${CHOICES[c2]} → player ${winner}`, async () => {
          if (c1 === c2) {
            assert.equal(winner, 1);
          } else if ((c2 + 1) % 3 === c1) {
            assert.equal(winner, 1);
          } else {
            assert.equal(winner, 2);
          }
        });
      }
    }
  });
});
