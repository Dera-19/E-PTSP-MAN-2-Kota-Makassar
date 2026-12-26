import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  AppTab,
  AuthSession,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CustomTemplate,
  DEFAULT_TTD_CONFIG,
  IncomingLetter,
  LetterRequest,
  RequestStatus,
  SignatoryKey,
  StaffMember,
  StaffRole,
  ToastItem,
  TtdConfig,
} from './types';
import { auth, createAuthAccountForStaff, googleProvider } from './lib/firebase';
import {
  createStaffMember,
  deleteCustomTemplate,
  deleteIncomingLetter,
  deleteLetterRequest,
  deleteStaffMember,
  deleteTrackingByCodeAndWa,
  fetchTemplatesOnce,
  getStaffMemberByEmail,
  saveCustomTemplate,
  saveTtdConfig,
  subscribeIncomingLetters,
  subscribeLetterRequests,
  subscribeStaff,
  subscribeTemplates,
  subscribeTtdConfig,
  syncTrackingStatus,
  updateLetterNomor,
  updateLetterRequestNomor,
  updateLetterRequestStatus,
  updateLetterTindakLanjut,
} from './lib/dataService';
import {
  exportBackupJSON,
  exportIncomingCSV,
  exportIncomingPDF,
  exportLetterRequestPDF,
  exportLetterRequestWord,
  exportRequestsCSV,
  exportRequestsPDF,
  previewTemplatePDF,
} from './lib/documentExport';
import {
  getStatusRekapanSuratMasuk,
  getTanggalHariIniIndo,
  hasAtasanAcc,
  isSuratForPejabat,
} from './lib/letterLogic';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ToastContainer';
import { MobileBottomNav, MobileHeader, Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { FloatingWhatsApp } from './components/FloatingWhatsApp';
import { IncomingFormView } from './components/IncomingFormView';
import { RequestFormView } from './components/RequestFormView';
import { LegalisirFormView } from './components/LegalisirFormView';
import { TrackingView } from './components/TrackingView';
import { LoginView } from './components/LoginView';
import { AdminInboxView } from './components/AdminInboxView';
import { AdminRequestsView } from './components/AdminRequestsView';
import { AdminStaffView } from './components/AdminStaffView';
import { AdminTemplatesView } from './components/AdminTemplatesView';
import { AdminTtdView } from './components/AdminTtdView';
import { PejabatView } from './components/PejabatView';
import {
  ArsipNomorModal,
  ConfirmServiceModal,
  DocPreviewModal,
  RekapanMasukModal,
  TindakLanjutAction,
  TindakLanjutModal,
} from './components/Modals';

function EptspApp() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);

  const [letters, setLetters] = useState<IncomingLetter[]>([]);
  const [requests, setRequests] = useState<LetterRequest[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [templates, setTemplates] = useState<CustomTemplate[]>([]);
  const [ttdConfig, setTtdConfig] = useState<TtdConfig>({ ...DEFAULT_TTD_CONFIG });
  const [dataLoading, setDataLoading] = useState(false);
  const [signatoryKey, setSignatoryKey] = useState<SignatoryKey>('kepala');

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState({
    open: false,
    title: '',
    subtitle: '',
    kode: '',
    wa: '',
  });
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    fileType: string;
    fileData: string;
  } | null>(null);
  const [tindakLanjutTarget, setTindakLanjutTarget] = useState<{
    letter: IncomingLetter;
    preset: TindakLanjutAction | '';
  } | null>(null);
  const [rekapanOpen, setRekapanOpen] = useState(false);
  const [arsipOpen, setArsipOpen] = useState(false);
  const [trackingWaPrefill, setTrackingWaPrefill] = useState('');

  const mainRef = useRef<HTMLElement>(null);

  const addToast = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
    },
    []
  );

  const closeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Load public custom templates once so dropdown works for visitors
  useEffect(() => {
    fetchTemplatesOnce()
      .then((list) => setTemplates(list))
      .catch(() => {
        // Handled silently if offline; ErrorBoundary catches fatal errors
      });
  }, []);

  // Auth state observer + RBAC resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || !user.email) {
        setSession(null);
        setAuthLoading(false);
        return;
      }

      const emailLower = user.email.toLowerCase();
      let role: AuthSession['role'] = 'unauthorized';
      let staffName = user.displayName || emailLower;

      if (user.emailVerified && emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
        role = 'admin';
        staffName = user.displayName || 'Admin TU';
      } else if (user.emailVerified) {
        try {
          const staffDoc = await getStaffMemberByEmail(emailLower);
          if (staffDoc) {
            role = staffDoc.role;
            staffName = staffDoc.name;
          }
        } catch {
          role = 'unauthorized';
        }
      }

      setSession({
        uid: user.uid,
        email: emailLower,
        emailVerified: user.emailVerified,
        displayName: user.displayName || staffName,
        photoURL: user.photoURL,
        role,
        staffName,
      });
      setAuthLoading(false);

      if (role === 'admin') {
        setActiveTab((prev) => (prev === 'login' ? 'admin' : prev));
      } else if (role === 'pejabat') {
        setActiveTab((prev) => (prev === 'login' ? 'pejabat' : prev));
      }
    });

    return unsub;
  }, []);

  // Live Firestore subscriptions gated on verified staff role
  const staffRole = session?.role;
  const isAdmin = staffRole === 'admin';
  const isPejabat = staffRole === 'pejabat';

  useEffect(() => {
    if (!isAdmin && !isPejabat) {
      setLetters([]);
      setRequests([]);
      setStaffList([]);
      return;
    }

    setDataLoading(true);
    const unsubs: Array<() => void> = [];
    const onErr = (err: unknown) => {
      console.error(err);
      setDataLoading(false);
    };

    unsubs.push(
      subscribeIncomingLetters((items) => {
        setLetters(items);
        setDataLoading(false);
      }, onErr)
    );
    unsubs.push(subscribeStaff(setStaffList, onErr));
    unsubs.push(subscribeTtdConfig(setTtdConfig, onErr));
    unsubs.push(subscribeTemplates(setTemplates, onErr));

    if (isAdmin) {
      unsubs.push(subscribeLetterRequests(setRequests, onErr));
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isAdmin, isPejabat]);

  const navigate = useCallback(
    (tab: AppTab) => {
      const adminOnly: AppTab[] = ['admin', 'req-admin', 'akun', 'template', 'ttd'];
      if (adminOnly.includes(tab) && !isAdmin) {
        setActiveTab('login');
        return;
      }
      if (tab === 'pejabat' && !isPejabat) {
        setActiveTab('login');
        return;
      }
      setActiveTab(tab);
      if (mainRef.current) mainRef.current.scrollTop = 0;
    },
    [isAdmin, isPejabat]
  );

  const handleEmailSignIn = async (email: string, password: string) => {
    setSigningIn(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        addToast('Email belum diverifikasi. Periksa kotak masuk email Anda.', 'warning');
      } else {
        addToast('Berhasil masuk ke portal.', 'success');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        addToast(
          'Login Email & Password belum aktif. Aktifkan dulu di Firebase Console (Authentication → Sign-in method).',
          'error'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password'
      ) {
        addToast('Email atau password salah.', 'error');
      } else if (code === 'auth/invalid-email') {
        addToast('Format email tidak valid.', 'warning');
      } else if (code === 'auth/too-many-requests') {
        addToast('Terlalu banyak percobaan gagal. Coba lagi beberapa saat.', 'warning');
      } else {
        addToast('Gagal masuk. Periksa koneksi dan coba lagi.', 'error');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      addToast('Berhasil masuk dengan akun Google.', 'success');
    } catch (err) {
      console.error(err);
      addToast('Gagal masuk dengan Google. Pastikan pop-up diizinkan.', 'error');
    } finally {
      setSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      addToast('Tautan verifikasi berhasil dikirim ulang ke email Anda.', 'success');
    } catch {
      addToast('Gagal mengirim ulang email verifikasi. Tunggu sebentar lalu coba lagi.', 'warning');
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const user = auth.currentUser;
    if (!user.emailVerified || !user.email) {
      addToast('Email masih belum terverifikasi. Klik tautan di kotak masuk Anda.', 'info');
      return;
    }
    const emailLower = user.email.toLowerCase();
    let role: AuthSession['role'] = 'unauthorized';
    let staffName = user.displayName || emailLower;
    if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
      role = 'admin';
      staffName = user.displayName || 'Admin TU';
    } else {
      try {
        const staffDoc = await getStaffMemberByEmail(emailLower);
        if (staffDoc) {
          role = staffDoc.role;
          staffName = staffDoc.name;
        }
      } catch {
        role = 'unauthorized';
      }
    }
    setSession({
      uid: user.uid,
      email: emailLower,
      emailVerified: true,
      displayName: user.displayName || staffName,
      photoURL: user.photoURL,
      role,
      staffName,
    });
    if (role === 'admin') {
      setActiveTab('admin');
      addToast('Email terverifikasi. Selamat datang di Dashboard Admin!', 'success');
    } else if (role === 'pejabat') {
      setActiveTab('pejabat');
      addToast('Email terverifikasi. Selamat datang di Ruang Disposisi!', 'success');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setActiveTab('home');
    addToast('Anda telah keluar dari portal.', 'info');
  };

  const handleCopyText = (text: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => addToast(`${label} (${text}) berhasil disalin.`, 'success'))
        .catch(() => addToast(`Salin manual: ${text}`, 'info'));
    } else {
      addToast(`Salin manual: ${text}`, 'info');
    }
  };

  const badges = useMemo(() => {
    const incomingPending = letters.filter((l) => {
      const c = getStatusRekapanSuratMasuk(l).code;
      return c !== 'SELESAI' && c !== 'DITOLAK';
    }).length;
    const reqPending = requests.filter((r) => r.status !== 'Selesai / Sudah Dicetak').length;
    const pejabatPending =
      isPejabat && session
        ? letters.filter(
            (l) =>
              isSuratForPejabat(l, session.staffName) &&
              !hasAtasanAcc(l) &&
              l.keputusanStatus !== 'DITOLAK'
          ).length
        : 0;
    return { incomingPending, reqPending, pejabatPending };
  }, [letters, requests, isPejabat, session]);

  // Action handlers
  const handleSaveLetterNomor = async (id: string, noSurat: string) => {
    if (!noSurat.trim()) {
      addToast('Nomor registrasi tidak boleh kosong.', 'warning');
      return;
    }
    await updateLetterNomor(id, noSurat.trim());
    addToast(`Nomor registrasi diperbarui ke ${noSurat.trim()}.`, 'success');
  };

  const handleDeleteLetter = async (id: string) => {
    const target = letters.find((l) => l.id === id);
    await deleteIncomingLetter(id);
    if (target) await deleteTrackingByCodeAndWa(target.noSurat, target.kontak);
    addToast('Surat masuk dihapus.', 'info');
  };

  const handleSaveTindakLanjut = async (
    aksi: TindakLanjutAction,
    tujuan: string,
    catatan: string
  ) => {
    if (!tindakLanjutTarget || !session) return;
    const { letter } = tindakLanjutTarget;
    const oleh = session.staffName;
    const tgl = getTanggalHariIniIndo();
    const riwayat = Array.isArray(letter.riwayat) ? [...letter.riwayat] : [];

    let nextTujuan = letter.tujuan;
    let nextStatus = letter.status;
    let nextNote = letter.balasanAdminPesan || letter.keputusanCatatan || '';

    if (aksi === 'DISPOSISI') {
      nextTujuan = tujuan || 'Admin TU';
      nextStatus = isPejabat
        ? `Disetujui & Diteruskan ke ${nextTujuan}`
        : `Diteruskan ke ${nextTujuan}`;
      if (isPejabat) nextNote = catatan;
      riwayat.push({
        oleh,
        aksi: isPejabat ? 'ACC & Disposisi' : 'Disposisi',
        ke: nextTujuan,
        catatan,
        tanggal: tgl,
      });
      await updateLetterTindakLanjut(
        letter.id,
        {
          tujuan: nextTujuan,
          status: nextStatus,
          ...(isPejabat
            ? {
                keputusanStatus: 'DISETUJUI',
                keputusanOleh: oleh,
                keputusanTanggal: tgl,
                keputusanCatatan: catatan,
              }
            : {}),
          riwayat,
        },
        isAdmin
      );
    } else if (aksi === 'ACC') {
      nextTujuan = 'Admin TU';
      nextStatus = `Disetujui (${oleh})`;
      nextNote = catatan;
      riwayat.push({ oleh, aksi: 'ACC / Disetujui', ke: 'Admin TU', catatan, tanggal: tgl });
      await updateLetterTindakLanjut(
        letter.id,
        {
          tujuan: nextTujuan,
          status: nextStatus,
          keputusanStatus: 'DISETUJUI',
          keputusanOleh: oleh,
          keputusanTanggal: tgl,
          keputusanCatatan: catatan,
          riwayat,
        },
        isAdmin
      );
    } else if (aksi === 'TOLAK') {
      nextTujuan = 'Admin TU';
      nextStatus = `Ditolak (${oleh})`;
      nextNote = catatan;
      riwayat.push({ oleh, aksi: 'Ditolak', ke: 'Admin TU', catatan, tanggal: tgl });
      await updateLetterTindakLanjut(
        letter.id,
        {
          tujuan: nextTujuan,
          status: nextStatus,
          keputusanStatus: 'DITOLAK',
          keputusanOleh: oleh,
          keputusanTanggal: tgl,
          keputusanCatatan: catatan,
          riwayat,
        },
        isAdmin
      );
    } else if (aksi === 'BALAS_SELESAI') {
      if (!/selesai/i.test(catatan)) {
        addToast('Balasan Admin wajib memuat kata "Selesai" agar tercatat di rekapan.', 'warning');
        return;
      }
      nextStatus = hasAtasanAcc(letter) ? 'Selesai' : 'Dibalas Admin (Menunggu ACC Atasan)';
      nextNote = catatan;
      riwayat.push({
        oleh,
        aksi: 'Balasan Admin (Selesai)',
        ke: 'Pemohon',
        catatan,
        tanggal: tgl,
      });
      await updateLetterTindakLanjut(
        letter.id,
        {
          status: nextStatus,
          balasanAdminOleh: oleh,
          balasanAdminPesan: catatan,
          balasanAdminTanggal: tgl,
          riwayat,
        },
        isAdmin
      );
    }

    await syncTrackingStatus({
      kodeReg: letter.noSurat,
      waPhone: letter.kontak,
      kategori: 'MASUK',
      jenis: 'Surat Masuk',
      nama: letter.pengirim,
      tujuan: nextTujuan,
      status: nextStatus,
      tanggalPengajuan: letter.tanggal,
      updatedLabel: tgl,
      catatanPublik: nextNote,
    });

    setTindakLanjutTarget(null);
    addToast('Tindak lanjut berhasil disimpan.', 'success');
  };

  const handleSaveReqNomor = async (
    id: string,
    noUrut: string,
    kodeKlasifikasi: string,
    bulanTahun: string
  ) => {
    await updateLetterRequestNomor(id, noUrut, kodeKlasifikasi, bulanTahun);
    addToast('Penomoran surat berhasil disimpan.', 'success');
  };

  const handleUpdateReqStatus = async (id: string, status: RequestStatus) => {
    await updateLetterRequestStatus(id, status);
    const req = requests.find((r) => r.id === id);
    if (req) {
      await syncTrackingStatus({
        kodeReg: req.kodeReg,
        waPhone: req.kontak,
        kategori: req.jenis === 'Legalisir Ijazah' ? 'LEGALISIR' : 'KELUAR',
        jenis: req.jenis,
        nama: req.nama,
        tujuan: 'Admin TU',
        status,
        tanggalPengajuan: req.tanggalPengajuan,
        updatedLabel: getTanggalHariIniIndo(),
        catatanPublik:
          status === 'Selesai / Sudah Dicetak'
            ? req.jenis === 'Legalisir Ijazah'
              ? 'Berkas legalisir siap diambil di loket PTSP dengan membawa ijazah asli.'
              : 'Surat selesai diproses dan dapat diambil di loket PTSP.'
            : '',
      });
    }
    addToast(`Status diperbarui: ${status}`, 'success');
  };

  const handleDeleteReq = async (id: string) => {
    const req = requests.find((r) => r.id === id);
    await deleteLetterRequest(id);
    if (req) await deleteTrackingByCodeAndWa(req.kodeReg, req.kontak);
    addToast('Permintaan surat dihapus.', 'info');
  };

  const handleExportReqPDF = async (req: LetterRequest) => {
    exportLetterRequestPDF(req, signatoryKey, ttdConfig, templates);
    await handleUpdateReqStatus(req.id, 'Selesai / Sudah Dicetak');
    addToast('PDF surat berhasil diunduh.', 'success');
  };

  const handleExportReqWord = async (req: LetterRequest) => {
    exportLetterRequestWord(req, signatoryKey, ttdConfig, templates);
    await handleUpdateReqStatus(req.id, 'Selesai / Sudah Dicetak');
    addToast('Dokumen Word surat berhasil diunduh.', 'success');
  };

  const handleAddStaff = async (
    email: string,
    name: string,
    role: StaffRole,
    password?: string
  ) => {
    if (password) {
      if (password.length < 6) {
        addToast('Password minimal 6 karakter.', 'warning');
        return;
      }
      try {
        await createAuthAccountForStaff(email, password);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed') {
          addToast(
            'Aktifkan penyedia Email/Password di Firebase Console terlebih dahulu.',
            'error'
          );
          return;
        }
        if (code === 'auth/email-already-in-use') {
          addToast(
            'Email sudah terdaftar di Firebase Auth; hak akses akan tetap disimpan.',
            'info'
          );
        } else {
          addToast('Gagal membuat akun login baru. Periksa email/password.', 'error');
          return;
        }
      }
    }
    await createStaffMember(email, name, role);
    addToast(
      password
        ? `Akun ${name} dibuat & email verifikasi dikirim.`
        : `Akun ${name} berhasil didaftarkan.`,
      'success'
    );
  };

  const handleDeleteStaff = async (staff: StaffMember) => {
    await deleteStaffMember(staff.id);
    addToast(`Akun ${staff.name} dihapus.`, 'info');
  };

  const handleSaveTemplate = async (
    tpl: Omit<CustomTemplate, 'createdAt' | 'updatedAt'>,
    isExisting: boolean
  ) => {
    await saveCustomTemplate(tpl, isExisting);
    addToast('Format surat berhasil disimpan.', 'success');
  };

  const handleDeleteTemplate = async (id: string) => {
    await deleteCustomTemplate(id);
    addToast('Format surat dihapus.', 'info');
  };

  const handleSavePejabatAtas = async (
    partial: Pick<TtdConfig, 'kepalaNama' | 'kepalaNip' | 'kepalaPangkat' | 'kepalaJabatan'>
  ) => {
    await saveTtdConfig({ ...ttdConfig, ...partial });
    addToast('Identitas pejabat atas berhasil disimpan.', 'success');
  };

  const handleSaveTtdBawah = async (
    partial: Pick<TtdConfig, 'ttdKepala' | 'ttdHumas' | 'ttdKesiswaan' | 'ttdKurikulum' | 'ttdSarpras'>
  ) => {
    await saveTtdConfig({ ...ttdConfig, ...partial });
    addToast('Nama penandatangan (TTD) berhasil disimpan.', 'success');
  };

  const handleResetTtd = async () => {
    await saveTtdConfig({ ...DEFAULT_TTD_CONFIG });
    addToast('Pengaturan pejabat & TTD dikembalikan ke bawaan.', 'info');
  };

  return (
    <div className="flex h-screen overflow-hidden bg-inner-canvas text-slate-800">
      <div className="hidden md:flex shrink-0">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={navigate}
          session={session}
          onLogout={handleLogout}
          badgeIncoming={badges.incomingPending}
          badgeRequests={badges.reqPending}
          badgePejabat={badges.pejabatPending}
        />
      </div>

      <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        {/* Mobile Header */}
        <MobileHeader
          onSelectTab={navigate}
          session={session}
          onLogout={handleLogout}
        />

        <ToastContainer toasts={toasts} onClose={closeToast} />

        <main ref={mainRef} className="flex-1 overflow-y-auto no-scrollbar">
          {activeTab === 'home' && (
            <HomeView onNavigate={navigate} onCopyPhone={handleCopyText} />
          )}

          {activeTab === 'user' && (
            <IncomingFormView
              onBack={() => navigate('home')}
              onToast={addToast}
              onSuccess={(title, kode, wa, subtitle) =>
                setConfirmState({ open: true, title, kode, wa, subtitle })
              }
            />
          )}

          {activeTab === 'req-user' && (
            <RequestFormView
              customTemplates={templates}
              onBack={() => navigate('home')}
              onToast={addToast}
              onSuccess={(title, kode, wa, subtitle) =>
                setConfirmState({ open: true, title, kode, wa, subtitle })
              }
            />
          )}

          {activeTab === 'legalisir' && (
            <LegalisirFormView
              onBack={() => navigate('home')}
              onToast={addToast}
              onSuccess={(title, kode, wa, subtitle) =>
                setConfirmState({ open: true, title, kode, wa, subtitle })
              }
            />
          )}

          {activeTab === 'tracking' && (
            <TrackingView
              key={trackingWaPrefill || 'manual'}
              initialWaLast4={trackingWaPrefill}
              onBack={() => navigate('home')}
              onToast={addToast}
            />
          )}

          {activeTab === 'login' && (
            <LoginView
              session={session}
              authLoading={authLoading}
              signingIn={signingIn}
              onEmailSignIn={handleEmailSignIn}
              onGoogleSignIn={handleGoogleSignIn}
              onResendVerification={handleResendVerification}
              onRefreshVerification={handleRefreshVerification}
              onLogout={handleLogout}
              onBack={() => navigate('home')}
            />
          )}

          {activeTab === 'admin' && isAdmin && (
            <AdminInboxView
              letters={letters}
              requests={requests}
              loading={dataLoading}
              onSaveNomor={handleSaveLetterNomor}
              onDelete={handleDeleteLetter}
              onPreviewDoc={(letter) =>
                setPreviewDoc({
                  title: `Surat Masuk: ${letter.noSurat}`,
                  fileName: letter.fileName,
                  fileType: letter.fileType,
                  fileData: letter.fileData,
                })
              }
              onOpenTindakLanjut={(letter, preset = '') =>
                setTindakLanjutTarget({ letter, preset })
              }
              onOpenRekapan={() => setRekapanOpen(true)}
              onExportCSV={() => exportIncomingCSV(letters)}
              onExportPDF={() => exportIncomingPDF(letters)}
              onExportJSON={() => {
                exportBackupJSON({
                  exportedAt: new Date().toISOString(),
                  letters,
                  requests,
                  staffList,
                  templates,
                  ttdConfig,
                });
                addToast('Backup JSON berhasil diunduh.', 'success');
              }}
            />
          )}

          {activeTab === 'req-admin' && isAdmin && (
            <AdminRequestsView
              requests={requests}
              loading={dataLoading}
              ttdConfig={ttdConfig}
              signatoryKey={signatoryKey}
              onChangeSignatory={setSignatoryKey}
              onSaveNomor={handleSaveReqNomor}
              onUpdateStatus={handleUpdateReqStatus}
              onDelete={handleDeleteReq}
              onPreviewBukti={(req) =>
                setPreviewDoc({
                  title: `Lampiran: ${req.nama}`,
                  fileName: req.buktiName,
                  fileType: req.buktiType,
                  fileData: req.buktiData,
                })
              }
              onExportPDF={handleExportReqPDF}
              onExportWord={handleExportReqWord}
              onOpenArsip={() => setArsipOpen(true)}
              onExportCSV={() => exportRequestsCSV(requests)}
              onExportListPDF={() => exportRequestsPDF(requests)}
            />
          )}

          {activeTab === 'akun' && isAdmin && (
            <AdminStaffView
              staffList={staffList}
              onAddStaff={handleAddStaff}
              onDeleteStaff={handleDeleteStaff}
            />
          )}

          {activeTab === 'template' && isAdmin && (
            <AdminTemplatesView
              templates={templates}
              onSave={handleSaveTemplate}
              onDelete={handleDeleteTemplate}
              onPreviewPDF={(tpl) => {
                if (!tpl.isi.trim()) {
                  addToast('Isi format surat masih kosong.', 'warning');
                  return;
                }
                previewTemplatePDF(tpl, ttdConfig);
              }}
            />
          )}

          {activeTab === 'ttd' && isAdmin && (
            <AdminTtdView
              config={ttdConfig}
              onSavePejabatAtas={handleSavePejabatAtas}
              onSaveTtdBawah={handleSaveTtdBawah}
              onReset={handleResetTtd}
            />
          )}

          {activeTab === 'pejabat' && isPejabat && session && (
            <PejabatView
              pejabatName={session.staffName}
              letters={letters}
              loading={dataLoading}
              onPreviewDoc={(letter) =>
                setPreviewDoc({
                  title: `Surat Masuk: ${letter.noSurat}`,
                  fileName: letter.fileName,
                  fileType: letter.fileType,
                  fileData: letter.fileData,
                })
              }
              onOpenTindakLanjut={(letter) =>
                setTindakLanjutTarget({ letter, preset: '' })
              }
            />
          )}
        </main>

        <MobileBottomNav
          activeTab={activeTab}
          onSelectTab={navigate}
          session={session}
          badgeIncoming={badges.incomingPending}
          badgeRequests={badges.reqPending}
          badgePejabat={badges.pejabatPending}
        />
      </div>

      {/* Floating WhatsApp Widget (public pages) */}
      {['home', 'user', 'req-user', 'legalisir', 'tracking', 'login'].includes(activeTab) && (
        <FloatingWhatsApp onCopyPhone={handleCopyText} />
      )}

      {/* Modals */}
      <ConfirmServiceModal
        open={confirmState.open}
        title={confirmState.title}
        subtitle={confirmState.subtitle}
        kode={confirmState.kode}
        wa={confirmState.wa}
        onTrack={(waLast4) => {
          setConfirmState((prev) => ({ ...prev, open: false }));
          setTrackingWaPrefill(waLast4);
          navigate('tracking');
        }}
        onClose={() => {
          setConfirmState((prev) => ({ ...prev, open: false }));
          navigate('home');
        }}
      />

      <DocPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />

      <TindakLanjutModal
        letter={tindakLanjutTarget?.letter || null}
        presetAction={tindakLanjutTarget?.preset || ''}
        isAdmin={isAdmin}
        staffList={staffList}
        currentStaffEmail={session?.email || ''}
        onClose={() => setTindakLanjutTarget(null)}
        onSave={handleSaveTindakLanjut}
      />

      <RekapanMasukModal
        open={rekapanOpen}
        letters={letters}
        onClose={() => setRekapanOpen(false)}
        onExportCSV={() => exportIncomingCSV(letters)}
        onExportPDF={() => exportIncomingPDF(letters)}
      />

      <ArsipNomorModal
        open={arsipOpen}
        requests={requests}
        onClose={() => setArsipOpen(false)}
        onCopy={handleCopyText}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EptspApp />
    </ErrorBoundary>
  );
}
