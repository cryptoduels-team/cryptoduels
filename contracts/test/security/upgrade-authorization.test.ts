import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deployFixture } from "../helpers/fixtures.js";
import { DEFAULT_ADMIN_ROLE, OPERATOR_ROLE } from "../helpers/constants.js";

/**
 * Security: UUPS _authorizeUpgrade — only DEFAULT_ADMIN_ROLE can upgrade.
 *
 * The vault uses `onlyRole(DEFAULT_ADMIN_ROLE)` inside `_authorizeUpgrade`.
 * Non-admin callers (operator, outsider) MUST be rejected.
 */

describe("Security: UUPS Upgrade Authorization", () => {
  it("admin upgrades proxy to V2 successfully", async () => {
    const { vault, vrfCoordinator, owner, viem } = await deployFixture();

    // Deploy V2 implementation
    const v2Impl = await viem.deployContract("CryptoDuelsVaultV2Mock", [
      vrfCoordinator.address,
    ]);

    // Admin calls upgradeToAndCall — should succeed
    await vault.write.upgradeToAndCall([v2Impl.address, "0x"], {
      account: owner.account,
    });

    // Verify the upgrade: read the new versionV2() function
    const v2 = await viem.getContractAt("CryptoDuelsVaultV2Mock", vault.address);
    const version = await v2.read.versionV2();
    assert.equal(version, 2n);
  });

  it("operator calling upgradeToAndCall reverts with AccessControlUnauthorizedAccount", async () => {
    const { vault, vrfCoordinator, operator, viem } = await deployFixture();

    const v2Impl = await viem.deployContract("CryptoDuelsVaultV2Mock", [
      vrfCoordinator.address,
    ]);

    await assert.rejects(
      vault.write.upgradeToAndCall([v2Impl.address, "0x"], {
        account: operator.account,
      }),
      (err: any) => {
        assert.ok(
          err.message.includes("AccessControlUnauthorizedAccount"),
          `Expected AccessControlUnauthorizedAccount, got: ${err.message}`
        );
        return true;
      }
    );
  });

  it("outsider calling upgradeToAndCall reverts with AccessControlUnauthorizedAccount", async () => {
    const { vault, vrfCoordinator, outsider, viem } = await deployFixture();

    const v2Impl = await viem.deployContract("CryptoDuelsVaultV2Mock", [
      vrfCoordinator.address,
    ]);

    await assert.rejects(
      vault.write.upgradeToAndCall([v2Impl.address, "0x"], {
        account: outsider.account,
      }),
      (err: any) => {
        assert.ok(
          err.message.includes("AccessControlUnauthorizedAccount"),
          `Expected AccessControlUnauthorizedAccount, got: ${err.message}`
        );
        return true;
      }
    );
  });
});
