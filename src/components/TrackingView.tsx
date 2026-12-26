import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  SearchCheck,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { NARAHUBUNG_WA, TrackingRecord } from '../types';
import { lookupTrackingByWaLast4 } from '../lib/dataService';
import { formatWhatsAppUrl } from '../lib/letterLogic';

interface Props {
  initialWaLast4?: string;
  onBack: () => void;
  onToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

function getStepState(status: string): {
  step: 1 | 2 | 3;
  rejected: boolean;
  labelBadge: string;
  badgeClass: string;
} {
  const s = (status || '').toLowerCase();
  if (s.includes('ditolak')) {
    return {
      step: 3,
      rejected: true,
      labelBadge: 'Ditolak',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (s.includes('selesai')) {
    return {
      step: 3,
      rejected: false,
      labelBadge: 'Selesai',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (s.includes('menunggu')) {
    return {
      step: 1,
      rejected: false,
      labelBadge: 'Menunggu',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    step: 2,
    rejected: false,
    labelBadge: 'Diproses',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  };
}

function getKategoriLabel(kat: TrackingRecord['kategori']): string {
  if (kat === 'MASUK') return 'Surat Masuk';
  if (kat === 'LEGALISIR') return 'Legalisir Ijazah';
  return 'Surat Keluar';
}

export function TrackingView({
  initialWaLast4 = '',
  onBack,
  onToast,
}: Props) {
  const [waLast4, setWaLast4] = useState(initialWaLast4.replace(/\D/g, '').slice(0, 4));
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [lastSearchedDigits, setLastSearchedDigits] = useState('');
  const [results, setResults] = useState<TrackingRecord[]>([]);

  const runLookup = useCallback(
    async (digits: string) => {
      const cleanLast4 = digits.replace(/\D/g, '').slice(0, 4);
      if (cleanLast4.length !== 4) {
        onToast('Masukkan tepat 4 digit terakhir nomor WhatsApp.', 'warning');
        return;
      }

      setLoading(true);
      setSearched(true);
      setLastSearchedDigits(cleanLast4);
      try {
        const records = await lookupTrackingByWaLast4(cleanLast4);
        setResults(records);
        if (records.length === 0) {
          onToast('Tidak ada pengajuan dengan 4 digit akhir WA tersebut.', 'info');
        }
      } catch (err) {
        console.error(err);
        setResults([]);
        onToast('Gagal memeriksa status surat. Silakan coba lagi.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    const clean = initialWaLast4.replace(/\D/g, '').slice(0, 4);
    if (clean.length === 4) {
      void runLookup(clean);
    }
  }, [initialWaLast4, runLookup]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup(waLast4);
  };

  return (
    <div className="min-h-full bg-beranda-custom py-8 pb-28 md:pb-10 px-4 sm:px-6 view-enter">
      <div className="max-w-3xl mx-auto rounded-3xl shadow-xl border border-white/15 overflow-hidden">
        <div className="bg-gradient-to-br from-emerald-950 via-teal-900 to-emerald-800 p-6 sm:p-8 text-white">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-lime-200 mb-1.5">
            <SearchCheck className="w-4 h-4 shrink-0" />
            <span>Pelacakan Cepat · MAN 2 Kota Makassar</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Lacak Status Surat
          </h1>
          <p className="text-xs sm:text-sm text-emerald-100/85 mt-1.5">
            Tanpa login dan tanpa kode registrasi. Cukup masukkan 4 digit terakhir nomor WhatsApp yang digunakan saat pengajuan.
          </p>
        </div>

        <div className="bg-white p-6 sm:p-8 space-y-6">
          <form onSubmit={handleSearch} className="space-y-4">
            <div>
              <label htmlFor="trk-wa" className="block text-xs font-bold text-slate-700 mb-1.5">
                4 Digit Terakhir Nomor WhatsApp <span className="text-rose-600">*</span>
              </label>
              <input
                id="trk-wa"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                required
                maxLength={4}
                value={waLast4}
                onChange={(e) => setWaLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Cth: 6789"
                className="w-full px-4 py-3.5 field-input rounded-xl text-xl font-bold font-mono tracking-[0.45em] text-center tabular-nums placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <SearchCheck className="w-4 h-4" />}
                {loading ? 'Mencari...' : 'Cek Status Surat'}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-colors text-sm cursor-pointer"
              >
                Kembali
              </button>
            </div>
          </form>

          <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs text-slate-600 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Demi privasi, hanya status proses, kode registrasi, inisial pemohon, dan catatan umum dari Tata Usaha yang ditampilkan. Jika terdapat lebih dari satu pengajuan dengan 4 digit akhir WA yang sama, semuanya akan ditampilkan.
            </span>
          </div>

          {searched && !loading && results.length === 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-center space-y-2">
              <p className="text-sm font-bold text-amber-950">Data tidak ditemukan</p>
              <p className="text-xs text-amber-900/80 leading-relaxed">
                Belum ada pengajuan yang tercatat dengan 4 digit terakhir WA{' '}
                <strong className="font-mono">{lastSearchedDigits}</strong>. Pastikan angka sesuai nomor yang dimasukkan saat mengirim pengajuan.
              </p>
              <a
                href={formatWhatsAppUrl(
                  NARAHUBUNG_WA,
                  `Assalamu'alaikum Admin TU MAN 2 Kota Makassar, saya ingin menanyakan status pengajuan dengan 4 digit akhir WA ${lastSearchedDigits}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-1 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Tanya Admin TU via WhatsApp
              </a>
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 px-1">
                <span>
                  Ditemukan <strong className="text-emerald-800">{results.length}</strong> pengajuan untuk akhiran WA{' '}
                  <strong className="font-mono text-slate-900">{lastSearchedDigits}</strong>
                </span>
              </div>

              {results.map((item) => {
                const stepState = getStepState(item.status);
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 sm:p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">
                          {getKategoriLabel(item.kategori)} · <span className="font-mono">{item.kodeReg}</span>
                        </div>
                        <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                          {item.jenis}
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Pemohon: <strong className="text-slate-800">{item.namaInitial}</strong> · Diajukan {item.tanggalPengajuan}
                        </p>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs font-bold border ${stepState.badgeClass}`}>
                        {stepState.labelBadge}
                      </span>
                    </div>

                    {/* 3-Step Visual Timeline */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {[
                        { num: 1, title: 'Diterima', desc: 'Masuk antrean TU' },
                        { num: 2, title: 'Diproses', desc: item.kategori === 'MASUK' && item.tujuan ? item.tujuan : 'Verifikasi TU' },
                        {
                          num: 3,
                          title: stepState.rejected ? 'Ditolak' : 'Selesai',
                          desc: stepState.rejected ? 'Lihat catatan' : 'Siap / Selesai',
                        },
                      ].map((stage) => {
                        const done = stepState.step >= stage.num;
                        const isRej = stage.num === 3 && stepState.rejected;
                        return (
                          <div
                            key={stage.num}
                            className={`rounded-xl p-3 border text-center transition-colors ${
                              isRej
                                ? 'bg-rose-50 border-rose-200 text-rose-800'
                                : done
                                  ? 'bg-white border-emerald-300 text-emerald-950'
                                  : 'bg-slate-50 border-slate-200 text-slate-400'
                            }`}
                          >
                            <div className="flex justify-center mb-1">
                              {isRej ? (
                                <XCircle className="w-5 h-5 text-rose-600" />
                              ) : done ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                              ) : (
                                <Clock className="w-5 h-5 text-slate-300" />
                              )}
                            </div>
                            <div className="text-xs font-bold">{stage.title}</div>
                            <div className="text-[10px] truncate opacity-80">{stage.desc}</div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="text-slate-500">Status Terkini</span>
                        <strong className="text-slate-900">{item.status}</strong>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="text-slate-500">Pembaruan Terakhir</span>
                        <span className="font-medium text-slate-800">{item.updatedLabel}</span>
                      </div>
                      {item.catatanPublik && (
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-[11px] font-semibold text-emerald-800 mb-0.5">
                            Catatan Tata Usaha / Pimpinan:
                          </div>
                          <p className="text-slate-800 leading-relaxed">{item.catatanPublik}</p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
