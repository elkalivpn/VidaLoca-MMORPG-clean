'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { playCoinSfx } from '@/lib/sfx';
import type { Clan } from '@/types/game';

interface ClanMemberItem {
  id: string;
  playerId: string;
  role: 'LEADER' | 'OFFICER' | 'MEMBER' | 'RECRUIT';
  player?: {
    id?: string;
    displayName?: string;
    level?: number;
    user?: { username?: string };
  };
}

interface ClanLeaderboardItem extends Clan {
  members?: ClanMemberItem[];
}

interface TerritoryItem {
  id: string;
  name: string;
  city: string;
  incomeRate?: number;
  controllerId?: string | null;
  controller?: { id: string; name: string; tag: string } | null;
}

const ROLE_LABELS: Record<ClanMemberItem['role'], string> = {
  LEADER: 'LÍDER',
  OFFICER: 'OFICIAL',
  MEMBER: 'MIEMBRO',
  RECRUIT: 'RECLUTA',
};

export default function ClansPanel() {
  const { token, player, refreshPlayer } = useAuth();
  const [myClan, setMyClan] = useState<ClanLeaderboardItem | null>(null);
  const [clans, setClans] = useState<ClanLeaderboardItem[]>([]);
  const [territories, setTerritories] = useState<TerritoryItem[]>([]);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [donateAmount, setDonateAmount] = useState('500');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDisband, setConfirmDisband] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [mine, lb, terr] = await Promise.all([
        api.myClan() as Promise<ClanLeaderboardItem | null>,
        api.clanLeaderboard() as Promise<{ clans?: ClanLeaderboardItem[] }>,
        api.territories() as Promise<TerritoryItem[]>,
      ]);
      setMyClan(mine || null);
      setClans(Array.isArray(lb?.clans) ? lb.clans : []);
      setTerritories(Array.isArray(terr) ? terr : []);
    } catch {
      /* ignore */
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    if (!token || busy) return;
    const trimmedName = name.trim();
    const trimmedTag = tag.trim().toUpperCase();
    if (trimmedName.length < 3) {
      setMsg('El nombre del clan debe tener al menos 3 caracteres.');
      return;
    }
    if (!/^[A-Z0-9]{2,6}$/.test(trimmedTag)) {
      setMsg(
        'El TAG del clan debe tener entre 2 y 6 caracteres alfanuméricos (A-Z, 0-9).',
      );
      return;
    }
    setBusy('create');
    try {
      await api.createClan(trimmedName, trimmedTag);
      setMsg('Clan creado');
      setName('');
      setTag('');
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function join(clanId: string) {
    if (!token) return;
    setBusy(`join-${clanId}`);
    try {
      await api.joinClan(clanId);
      setMsg('Te uniste al clan');
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function leave() {
    if (!token) return;
    setBusy('leave');
    try {
      await api.leaveClan();
      setMsg('Saliste del clan');
      setConfirmDisband(false);
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function transferLeadership(targetPlayerId: string) {
    if (!token) return;
    setBusy(`transfer-${targetPlayerId}`);
    try {
      const res = await api.transferClanLeadership(targetPlayerId);
      setMsg(`Liderazgo transferido a ${res.newLeaderName}`);
      setConfirmDisband(false);
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function kickMember(targetPlayerId: string) {
    if (!token) return;
    setBusy(`kick-${targetPlayerId}`);
    try {
      const res = await api.kickClanMember(targetPlayerId);
      setMsg(`${res.targetName} ha sido expulsado del clan`);
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function disband() {
    if (!token) return;
    setBusy('disband');
    try {
      await api.disbandClan();
      setMsg('Clan disuelto correctamente');
      setConfirmDisband(false);
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function donate() {
    if (!token) return;
    const amount = Number(donateAmount);
    if (!Number.isFinite(amount) || amount < 50) {
      setMsg('Introduce un aporte mínimo de 50 €');
      return;
    }
    setBusy('donate');
    try {
      const res = await api.donateToClan(amount);
      playCoinSfx();
      setMsg(
        `Aportaste ${res.donated.toLocaleString('es-ES')} € al clan (Fondos: ${res.clanFunds.toLocaleString('es-ES')} €)`,
      );
      await Promise.all([load(), refreshPlayer()]);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function claim(territoryId: string) {
    if (!token) return;
    setBusy(`claim-${territoryId}`);
    try {
      await api.claimTerritory(territoryId);
      playCoinSfx();
      setMsg('Territorio conquistado (escudo de protección de 2h activo)');
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  async function collectTax(territoryId: string) {
    if (!token) return;
    setBusy(`collect-${territoryId}`);
    try {
      const res = await api.collectClanTerritoryTax(territoryId);
      playCoinSfx();
      setMsg(
        `Recaudados ${res.taxAmount.toLocaleString('es-ES')} € en ${res.territoryName} (+50 XP de clan)`,
      );
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  }

  const myMember = myClan?.members?.find(
    (m) => m.playerId === player?.id || m.player?.id === player?.id,
  );
  const myRole =
    myMember?.role ??
    (myClan?.leaderId && myClan.leaderId === player?.id ? 'LEADER' : undefined);

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-amber-400">
        Clanes &amp; Guerra Territorial
      </h2>
      {msg && (
        <p className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {msg}
        </p>
      )}

      {myClan ? (
        <div className="rounded-lg border border-amber-500/30 bg-zinc-900/60 p-4 text-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-amber-300">
                [{myClan.tag}] {myClan.name}
              </div>
              <div className="text-xs text-zinc-400">
                Nivel {myClan.level} · Fondos{' '}
                {myClan.funds.toLocaleString('es-ES')} € · Miembros{' '}
                {myClan.members?.length ?? 0}
              </div>
            </div>
            {myRole === 'LEADER' ? (
              confirmDisband ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => {
                      void disband();
                    }}
                    className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    Confirmar disolver
                  </button>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => setConfirmDisband(false)}
                    className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:text-white disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => setConfirmDisband(true)}
                  className="text-xs text-red-400 underline hover:text-red-300 disabled:opacity-50"
                >
                  Disolver Clan
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  void leave();
                }}
                className="text-xs text-red-400 underline hover:text-red-300 disabled:opacity-50"
              >
                Salir
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
            <input
              type="number"
              min={50}
              step={50}
              value={donateAmount}
              onChange={(e) => setDonateAmount(e.target.value)}
              className="w-28 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
              placeholder="500"
            />
            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                void donate();
              }}
              className="rounded bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
            >
              Donar € al Clan
            </button>
            <span className="text-[11px] text-zinc-500">
              Conquistar un territorio cuesta 2.500 € de fondos del clan.
            </span>
          </div>

          {myClan.members && myClan.members.length > 0 && (
            <div className="border-t border-zinc-800 pt-3 space-y-2">
              <div className="text-xs font-semibold text-zinc-300">
                Miembros ({myClan.members.length})
              </div>
              <ul className="space-y-1.5">
                {myClan.members.map((m) => {
                  const memberPlayerId = m.playerId || m.player?.id || '';
                  const isSelf =
                    Boolean(player?.id) && memberPlayerId === player?.id;
                  const memberName =
                    m.player?.displayName ||
                    m.player?.user?.username ||
                    'Miembro';
                  const canTransfer =
                    myRole === 'LEADER' && !isSelf && Boolean(memberPlayerId);
                  const canKick =
                    !isSelf &&
                    Boolean(memberPlayerId) &&
                    (myRole === 'LEADER' ||
                      (myRole === 'OFFICER' &&
                        m.role !== 'LEADER' &&
                        m.role !== 'OFFICER'));

                  return (
                    <li
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          {ROLE_LABELS[m.role] ?? m.role}
                        </span>
                        <span className="font-medium text-zinc-200">
                          {memberName}
                          {isSelf ? ' (Tú)' : ''}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Nv. {m.player?.level ?? 1}
                        </span>
                      </div>
                      {(canTransfer || canKick) && (
                        <div className="flex items-center gap-1.5">
                          {canTransfer && (
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => {
                                void transferLeadership(memberPlayerId);
                              }}
                              className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                            >
                              Hacer Líder
                            </button>
                          )}
                          {canKick && (
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => {
                                void kickMember(memberPlayerId);
                              }}
                              className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                            >
                              Expulsar
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input
            className="flex-1 min-w-[160px] rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm"
            placeholder="Nombre del clan (mín. 3)"
            minLength={3}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="w-24 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm uppercase"
            placeholder="TAG (2-6)"
            minLength={2}
            maxLength={6}
            value={tag}
            onChange={(e) => setTag(e.target.value)}
          />
          <button
            type="button"
            disabled={!!busy}
            onClick={() => {
              void create();
            }}
            className="rounded bg-amber-500/20 px-3 py-1 text-sm text-amber-300 disabled:opacity-50"
          >
            {busy === 'create' ? 'Creando…' : 'Crear'}
          </button>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold text-zinc-300 mb-2">
          Ranking de clanes
        </h3>
        <ul className="space-y-2">
          {clans.map((c) => (
            <li
              key={c.id}
              className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 text-sm flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-medium">
                  [{c.tag}] {c.name}
                </div>
                <div className="text-xs text-zinc-500">
                  Nv. {c.level} · Fondos{' '}
                  {Math.round(c.funds).toLocaleString('es-ES')} € · Miembros:{' '}
                  {c.members?.length ?? 0}
                </div>
              </div>
              {!myClan && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    void join(c.id);
                  }}
                  className="text-xs text-amber-400 underline disabled:opacity-50"
                >
                  {busy === `join-${c.id}` ? '…' : 'Unirse'}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {territories.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-zinc-300 mb-2">
            Territorios en Disputa (Recaudación cada 4h)
          </h3>
          <ul className="space-y-2">
            {territories.map((t) => {
              const controlledByMine = Boolean(
                myClan && t.controller?.id === myClan.id,
              );
              return (
                <li
                  key={t.id}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 text-sm flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-medium">{t.name}</div>
                    <div className="text-xs text-zinc-500">
                      {t.city} · Controla:{' '}
                      {t.controller
                        ? `[${t.controller.tag}] ${t.controller.name}`
                        : 'Libre'}
                      {typeof t.incomeRate === 'number'
                        ? ` · Renta ${(t.incomeRate * 2).toLocaleString('es-ES')} €/4h`
                        : ''}
                    </div>
                  </div>
                  {myClan && controlledByMine && (
                    <button
                      type="button"
                      disabled={!!busy}
                      className="rounded bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
                      onClick={() => {
                        void collectTax(t.id);
                      }}
                    >
                      {busy === `collect-${t.id}`
                        ? 'Recaudando…'
                        : 'Recaudar Impuestos'}
                    </button>
                  )}
                  {myClan && !controlledByMine && (
                    <button
                      type="button"
                      disabled={!!busy}
                      className="rounded bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
                      onClick={() => {
                        void claim(t.id);
                      }}
                    >
                      {busy === `claim-${t.id}`
                        ? 'Reclamando…'
                        : 'Reclamar (2.500 €)'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
