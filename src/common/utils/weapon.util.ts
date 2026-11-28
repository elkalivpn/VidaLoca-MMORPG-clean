import { ItemType, type Prisma } from '@prisma/client';

export interface WeaponTemplateLike {
  name: string;
  type?: ItemType | string | null;
  stats?: unknown;
}

type PlayerWeaponTx = Partial<Pick<Prisma.TransactionClient, 'playerWeapon'>>;

export async function ensurePlayerWeaponTx(
  tx: PlayerWeaponTx,
  playerId: string,
  template: WeaponTemplateLike | null | undefined,
  options?: { equip?: boolean },
): Promise<void> {
  if (!template || template.type !== ItemType.WEAPON) {
    return;
  }

  const weaponDelegate = tx.playerWeapon;
  if (!weaponDelegate) {
    return;
  }

  const stats =
    template.stats && typeof template.stats === 'object'
      ? (template.stats as Record<string, unknown>)
      : {};

  const existingWeapon = await weaponDelegate.findFirst({
    where: { playerId, name: template.name },
  });

  let weaponId = existingWeapon?.id;
  if (!weaponId) {
    const created = (await weaponDelegate.create({
      data: {
        playerId,
        name: template.name,
        damage: typeof stats.damage === 'number' ? stats.damage : 30,
        range: typeof stats.range === 'number' ? stats.range : 40,
        accuracy: typeof stats.accuracy === 'number' ? stats.accuracy : 75,
        equipped: false,
      },
    })) as { id?: string } | null | undefined;
    weaponId = created?.id;
  }

  if (options?.equip && weaponId) {
    await weaponDelegate.updateMany({
      where: { playerId, equipped: true },
      data: { equipped: false },
    });
    await weaponDelegate.update({
      where: { id: weaponId },
      data: { equipped: true },
    });
  }
}

export async function unequipPlayerWeaponTx(
  tx: PlayerWeaponTx,
  playerId: string,
  template: WeaponTemplateLike | null | undefined,
): Promise<void> {
  if (!template || template.type !== ItemType.WEAPON) {
    return;
  }

  const weaponDelegate = tx.playerWeapon;
  if (!weaponDelegate) {
    return;
  }

  await weaponDelegate.updateMany({
    where: { playerId, name: template.name, equipped: true },
    data: { equipped: false },
  });
}
