import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Chess, type Square } from 'chess.js';
import { type EvalResult } from '../lib/stockfish';
import { analyzeAdminStockfish4000 } from '../lib/stockfishWasm';
import { formatEval } from '../lib/evaluation';
import { OPENING_PATTERNS } from '../lib/openings';
import {
  adminErrorMessage,
  getAdminStatus,
  grantAdmin,
  listAdmins,
  revokeAdmin,
  type AdminAccount,
} from '../lib/admin';
import SvgIcon from './SvgIcon';

interface AdminPanelProps {
  currentFen: string;
  onClose: () => void;
  onAccessChanged: () => void;
  autoHintsEnabled: boolean;
  onAutoHintsChange: (enabled: boolean) => void;
  autoMoveEnabled: boolean;
  onAutoMoveChange: (enabled: boolean) => void;
  autoMoveMinSec: number;
  autoMoveMaxSec: number;
  onAutoMoveDelayChange: (minSec: number, maxSec: number) => void;
}

type AdminTab = 'analysis' | 'openings' | 'access';

const START_FEN = new Chess().fen();

function uciOf(move: { from: string; to: string; promotion?: string }): string {
  return `${move.from}${move.to}${move.promotion || ''}`;
}

function promotionOf(uci: string): 'q' | 'r' | 'b' | 'n' {
  const promotion = uci[4];
  return promotion === 'r' || promotion === 'b' || promotion === 'n' ? promotion : 'q';
}

function lineToSan(moves: string[]): string {
  const game = new Chess();
  const sans: string[] = [];
  for (const uci of moves) {
    try {
      sans.push(game.move({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        promotion: promotionOf(uci),
      }).san);
    } catch {
      return moves.join(' ');
    }
  }
  return sans.join(' ');
}

function fenAfterUci(fen: string, uci: string): string {
  const game = new Chess(fen);
  game.move({
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: promotionOf(uci),
  });
  return game.fen();
}

function fenAfterLine(moves: string[]): string {
  let fen = START_FEN;
  for (const uci of moves) fen = fenAfterUci(fen, uci);
  return fen;
}

export default function AdminPanel({
  currentFen,
  onClose,
  onAccessChanged,
  autoHintsEnabled,
  onAutoHintsChange,
  autoMoveEnabled,
  onAutoMoveChange,
  autoMoveMinSec,
  autoMoveMaxSec,
  onAutoMoveDelayChange,
}: AdminPanelProps) {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [tab, setTab] = useState<AdminTab>('analysis');
  const [fen, setFen] = useState(currentFen);
  const [depth, setDepth] = useState(18);
  const [result, setResult] = useState<EvalResult | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [openingQuery, setOpeningQuery] = useState('');
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [accessError, setAccessError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    getAdminStatus()
      .then(value => { if (active) setAuthorized(value); })
      .catch(() => { if (active) setAuthorized(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setFen(currentFen);
  }, [currentFen]);

  useEffect(() => {
    if (authorized !== true) {
      setResult(null);
      setAnalysisLoading(false);
      return;
    }

    let active = true;
    setAnalysisError('');
    setResult(null);
    try {
      new Chess(fen);
    } catch {
      setAnalysisError('Некорректный FEN позиции.');
      setAnalysisLoading(false);
      return () => { active = false; };
    }

    setAnalysisLoading(true);
    const movetimeMs = depth >= 20 ? 2500 : depth >= 18 ? 1600 : 800;
    analyzeAdminStockfish4000(fen, { depth, movetimeMs, multiPv: 2 })
      .then(value => {
        if (!active) return;
        setResult(value);
        setAnalysisLoading(false);
      })
      .catch(error => {
        if (!active) return;
        if (error instanceof Error && error.message === 'superseded') return;
        setAnalysisError(adminErrorMessage(error));
        setAnalysisLoading(false);
      });
    return () => { active = false; };
  }, [authorized, fen, depth]);

  const legalMoves = useMemo(() => {
    try {
      return new Chess(fen).moves({ verbose: true }).map(move => ({
        uci: uciOf(move),
        san: move.san,
      }));
    } catch {
      return [];
    }
  }, [fen]);

  const firstMoves = useMemo(() => {
    return new Chess(START_FEN).moves({ verbose: true }).map(move => ({
      uci: uciOf(move),
      san: move.san,
    }));
  }, []);

  const openingRows = useMemo(() => OPENING_PATTERNS.map(pattern => ({
    ...pattern,
    line: lineToSan(pattern.moves),
  })), []);

  const filteredOpenings = useMemo(() => {
    const query = openingQuery.trim().toLowerCase();
    if (!query) return openingRows;
    return openingRows.filter(pattern =>
      `${pattern.name} ${pattern.eco || ''} ${pattern.moves.join(' ')} ${pattern.line}`.toLowerCase().includes(query),
    );
  }, [openingQuery, openingRows]);

  const loadAdmins = useCallback(async () => {
    setAccessLoading(true);
    setAccessError('');
    try {
      setAdmins(await listAdmins());
    } catch (error) {
      setAccessError(adminErrorMessage(error));
    } finally {
      setAccessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'access' && authorized === true) void loadAdmins();
  }, [authorized, loadAdmins, tab]);

  async function refreshAccess() {
    try {
      const stillAdmin = await getAdminStatus();
      setAuthorized(stillAdmin);
      onAccessChanged();
      if (!stillAdmin) onClose();
    } catch {
      setAuthorized(false);
      onAccessChanged();
      onClose();
    }
  }

  async function handleGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccessError('');
    setNotice('');
    try {
      await grantAdmin(adminEmail.trim());
      setAdminEmail('');
      setNotice('Доступ выдан. Пользователь увидит панель после входа или обновления сессии.');
      await loadAdmins();
      await refreshAccess();
    } catch (error) {
      setAccessError(adminErrorMessage(error));
    }
  }

  async function handleRevoke(account: AdminAccount) {
    if (!account.email) {
      setAccessError('У этого аккаунта нет email для отзыва доступа.');
      return;
    }
    if (!window.confirm(`Отозвать admin-доступ у ${account.email}?`)) return;
    setAccessError('');
    setNotice('');
    try {
      await revokeAdmin(account.email);
      setNotice('Доступ отозван.');
      await loadAdmins();
      await refreshAccess();
    } catch (error) {
      setAccessError(adminErrorMessage(error));
    }
  }

  function openPosition(nextFen: string) {
    setFen(nextFen);
    setTab('analysis');
  }

  return (
    <div className="modal-overlay admin-panel-overlay" onClick={onClose}>
      <div
        className="modal admin-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-panel-title"
        onClick={event => event.stopPropagation()}
      >
        <div className="modal__header">
          <div>
            <h3 className="modal__title" id="admin-panel-title">
              <SvgIcon name="lock" size={18} /> Скрытая админ-панель
            </h3>
            <p className="admin-panel__subtitle">Закрытый режим анализа EvalChess</p>
          </div>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Закрыть">×</button>
        </div>

        {authorized === null ? (
          <div className="modal__body admin-panel__message">Проверяем права администратора…</div>
        ) : !authorized ? (
          <div className="modal__body admin-panel__message admin-panel__message--denied">
            <strong>Доступ запрещён.</strong>
            <span>Эта панель доступна только аккаунтам с admin-ролью в Supabase.</span>
          </div>
        ) : (
          <>
            <div className="admin-panel__tabs" role="tablist" aria-label="Разделы админ-панели">
              <button type="button" role="tab" aria-selected={tab === 'analysis'} className={tab === 'analysis' ? 'is-active' : ''} onClick={() => setTab('analysis')}>Анализ</button>
              <button type="button" role="tab" aria-selected={tab === 'openings'} className={tab === 'openings' ? 'is-active' : ''} onClick={() => setTab('openings')}>Дебюты</button>
              <button type="button" role="tab" aria-selected={tab === 'access'} className={tab === 'access' ? 'is-active' : ''} onClick={() => setTab('access')}>Доступ</button>
            </div>

            <div className="modal__body admin-panel__body">
              {tab === 'analysis' && (
                <section className="admin-section">
                  <div className="admin-section__heading">
                    <h4>Лучшие ходы</h4>
                    <span>Stockfish 19 NNUE (~4000 ELO) · только admin</span>
                  </div>
                  <div className="admin-live-note">
                    <div>
                      <strong>Авто-подсказки в реальном времени</strong>
                      <span>{autoHintsEnabled ? 'включены' : 'выключены'}</span>
                    </div>
                    <label>
                      <input
                        type="checkbox"
                        checked={autoHintsEnabled}
                        onChange={event => onAutoHintsChange(event.target.checked)}
                      />
                      Показывать лучший ход автоматически
                    </label>
                    <p>Обновляется после каждого хода без отдельной кнопки анализа.</p>
                  </div>
                  <div className="admin-live-note">
                    <div>
                      <strong>Авто-ходы (только admin)</strong>
                      <span>{autoMoveEnabled ? `активно (${autoMoveMinSec}–${autoMoveMaxSec}с)` : 'выключены'}</span>
                    </div>
                    <label>
                      <input
                        type="checkbox"
                        checked={autoMoveEnabled}
                        onChange={event => onAutoMoveChange(event.target.checked)}
                      />
                      Выполнять лучший ход автоматически в ваш ход
                    </label>
                    <div className="admin-inline-controls">
                      <label htmlFor="admin-auto-min">Раздумья от (сек)</label>
                      <input
                        id="admin-auto-min"
                        type="number"
                        min={1}
                        max={120}
                        value={autoMoveMinSec}
                        onChange={e => {
                          const nextMin = Math.max(1, Math.min(120, Number(e.target.value) || 10));
                          onAutoMoveDelayChange(nextMin, Math.max(nextMin, autoMoveMaxSec));
                        }}
                        style={{ width: 68 }}
                      />
                      <label htmlFor="admin-auto-max">до (сек)</label>
                      <input
                        id="admin-auto-max"
                        type="number"
                        min={1}
                        max={120}
                        value={autoMoveMaxSec}
                        onChange={e => {
                          const nextMax = Math.max(1, Math.min(120, Number(e.target.value) || 20));
                          onAutoMoveDelayChange(Math.min(autoMoveMinSec, nextMax), nextMax);
                        }}
                        style={{ width: 68 }}
                      />
                    </div>
                    <p>В ваш ход движок случайным образом «думает» {autoMoveMinSec}–{autoMoveMaxSec} секунд и делает сильнейший ход (с защитой от цейтнота).</p>
                  </div>
                  <label htmlFor="admin-fen">FEN позиции</label>
                  <input
                    id="admin-fen"
                    className="admin-fen-input"
                    value={fen}
                    onChange={event => setFen(event.target.value)}
                    spellCheck={false}
                  />
                  <div className="admin-inline-controls">
                    <label htmlFor="admin-depth">Глубина анализа</label>
                    <select id="admin-depth" value={depth} onChange={event => setDepth(Number(event.target.value))}>
                      <option value={14}>14 · быстро (~3500 ELO)</option>
                      <option value={18}>18 · сильнее (~3800 ELO)</option>
                      <option value={20}>20 · максимум (~4000 ELO)</option>
                    </select>
                    <button type="button" className="btn btn--sm btn--secondary" onClick={() => setFen(currentFen)}>Текущая позиция</button>
                  </div>

                  {analysisError && <div className="admin-message admin-message--error" role="alert">{analysisError}</div>}
                  {analysisLoading && <div className="admin-message">Анализируем позицию…</div>}
                  {result && !analysisLoading && (
                    <div className="admin-best-grid">
                      <div className="admin-best-card">
                        <span>Лучший ход</span>
                        <strong>{result.bestMoveSan || '—'} {result.bestMove && `(${result.bestMove})`}</strong>
                        <small>{formatEval(result.score, result.mate)} · глубина {result.depth}</small>
                      </div>
                      {result.secondBestMove && (
                        <div className="admin-best-card admin-best-card--alternative">
                          <span>Альтернатива</span>
                          <strong>{result.secondBestMoveSan || '—'} ({result.secondBestMove})</strong>
                          <small>Второй по силе кандидат</small>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="admin-section__heading admin-section__heading--spaced">
                    <h4>Все легальные ходы из позиции</h4>
                    <span>{legalMoves.length}</span>
                  </div>
                  <div className="admin-move-list">
                    {legalMoves.map(move => (
                      <button
                        type="button"
                        key={move.uci}
                        onClick={() => openPosition(fenAfterUci(fen, move.uci))}
                        title={`Анализировать позицию после ${move.san}`}
                      >
                        <strong>{move.san}</strong>
                        <code>{move.uci}</code>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {tab === 'openings' && (
                <section className="admin-section">
                  <div className="admin-section__heading">
                    <h4>Книга дебютов</h4>
                    <span>{OPENING_PATTERNS.length} сохранённых линий</span>
                  </div>
                  <h4>Все легальные первые ходы</h4>
                  <div className="admin-first-moves">
                    {firstMoves.map(move => (
                      <button type="button" key={move.uci} onClick={() => openPosition(fenAfterUci(START_FEN, move.uci))}>
                        <strong>{move.san}</strong>
                        <code>{move.uci}</code>
                      </button>
                    ))}
                  </div>
                  <label htmlFor="admin-opening-search">Поиск по названиям, ECO и ходам</label>
                  <input
                    id="admin-opening-search"
                    value={openingQuery}
                    onChange={event => setOpeningQuery(event.target.value)}
                    placeholder="Например: Найдорф или e2e4"
                  />
                  <div className="admin-opening-list">
                    {filteredOpenings.map(pattern => (
                      <article className="admin-opening-row" key={pattern.id}>
                        <div className="admin-opening-row__title">
                          <strong>{pattern.name}</strong>
                          <span>{pattern.eco || '—'} · {pattern.kind === 'gambit' ? 'гамбит' : 'дебют'}</span>
                        </div>
                        <code>{pattern.line}</code>
                        <button type="button" className="btn btn--sm btn--ghost" onClick={() => openPosition(fenAfterLine(pattern.moves))}>Анализ</button>
                      </article>
                    ))}
                    {filteredOpenings.length === 0 && <div className="admin-empty">Ничего не найдено.</div>}
                  </div>
                  <p className="admin-panel__hint">Книга локальная и offline: показываются все сохранённые линии, а не претендует на полную теорию всех дебютов.</p>
                </section>
              )}

              {tab === 'access' && (
                <section className="admin-section">
                  <div className="admin-section__heading">
                    <h4>Управление доступом</h4>
                    <span>Supabase Auth</span>
                  </div>
                  <form className="admin-grant-form" onSubmit={handleGrant}>
                    <label htmlFor="admin-email">Email существующего аккаунта</label>
                    <input
                      id="admin-email"
                      type="email"
                      value={adminEmail}
                      onChange={event => setAdminEmail(event.target.value)}
                      placeholder="user@example.com"
                      autoComplete="email"
                      required
                    />
                    <button type="submit" className="btn btn--primary" disabled={accessLoading || !adminEmail.trim()}>Выдать доступ</button>
                  </form>
                  {notice && <div className="admin-message admin-message--success" role="status">{notice}</div>}
                  {accessError && <div className="admin-message admin-message--error" role="alert">{accessError}</div>}
                  <div className="admin-section__heading admin-section__heading--spaced">
                    <h4>Администраторы</h4>
                    <span>{accessLoading ? 'Загрузка…' : admins.length}</span>
                  </div>
                  <div className="admin-account-list">
                    {admins.map(account => (
                      <div className="admin-account-row" key={account.user_id}>
                        <div>
                          <strong>{account.email || account.user_id}</strong>
                          <small>{account.user_id}</small>
                        </div>
                        <button type="button" className="btn btn--sm btn--danger" onClick={() => void handleRevoke(account)}>Отозвать</button>
                      </div>
                    ))}
                    {!accessLoading && admins.length === 0 && <div className="admin-empty">Администраторов не найдено.</div>}
                  </div>
                  <p className="admin-panel__hint">Для этой панели роль не берётся из профиля или localStorage. Последнего администратора отозвать нельзя.</p>
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
