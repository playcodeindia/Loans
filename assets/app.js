
/* ==========================================================================
   FIREBASE BOOTSTRAP
   ========================================================================== */

const firebaseConfig = {
    apiKey: "AIzaSyC799pLj50Sg877kdBPTIXkJPRGHr4ZC4s",
    authDomain: "playcodesetup.firebaseapp.com",
    databaseURL: "https://playcodesetup-default-rtdb.firebaseio.com",
    projectId: "playcodesetup",
    storageBucket: "playcodesetup.firebasestorage.app",
    messagingSenderId: "548277697840",
    appId: "1:548277697840:web:df6c2524d22ca93d089cf5"
};
if (!firebase.apps.length) { firebase.initializeApp(firebaseConfig); }
const db = firebase.database();
const auth = firebase.auth();
const googleProvider = new firebase.auth.GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/* ==========================================================================
   GLOBAL STATE
   ========================================================================== */

/* FALLBACK defaults — only used if Firebase has NO saved rates. */
const DEFAULT_INTEREST_MATRIX = { 1: 8, 2: 10, 3: 15, 6: 16, 8: 16, 12: 18 };

/* The live matrix — starts empty. Populated from Firebase. */
let interestMatrix = {};

/* Flag: has Firebase responded yet? */
let interestRatesLoaded = false;
let interestRatesLoadPromise = null;
let interestRatesLoadResolve = null;
let interestRatesLoadReject = null;

let activeUser = null;
const DEFAULT_PROCESSING_FEE = 249; // legacy default, used ONLY after a confirmed empty Firebase node
let globalProcessingFee = null;
let processingFeeLoaded = false;
let processingFeeSource = 'loading';
let processingFeeError = null;
let configSubscriptionsActive = false;
let configFeeRef = null;
let configRatesRef = null;
let adminLedgerListenerRef = null;
let rateDraftOrigin = null;
let feeDraftOrigin = null;
let userCreditScore = 283;
let currentAdminTab = 'registry';

let appLoanType = 'Personal';
let appSelectedTenure = null;
let appSelectedInterest = null;
let appFeeMode = 'upfront';

let draftMatrix = {};

let adminLedgerCache = {};
let activeAdminTargetLoan = null;
let activeAdminTargetDetails = null;
let activeDetailLoanKey = null;
let activeDetailLoanData = null;

let googleAuthInProgress = false;
let googleAuthRestoreInProgress = false;

let userLoansListenerRef = null;
let cachedUserLoans = [];
let myLoansCurrentFilter = 'all';

/* v4.5: additive in-app code confirmation and customer notifications. */
let consumerBookingEnabled = false;
let consumerBookingTarget = null;
let consumerBookingRequestId = '';
let consumerBookingApproved = false;
let consumerBookingCurrentRequestDigest = '';
let consumerBookingConsentRef = null;
let consumerBookingRequestRef = null;
let consumerBookingCodeSentAt = 0;
let consumerBookingMode = '';
let bookingResendBusy = false;
let customerBookingResendBusy = false;
const BOOKING_RESEND_COOLDOWN_MS = 30 * 1000;
const BOOKING_CODE_EXPIRY_MS = 10 * 60 * 1000;
let consumerBookingLookupRevision = 0;
let customerBookingRequestsRef = null;
let customerBookingRequestCache = {};
let customerBookingConsentsRef = null;
let customerBookingConsentCache = {};
let selectedCustomerBookingRequestId = '';
const bookingLocalAttempts = Object.create(null);


/* ==========================================================================
   UTILITIES
   ========================================================================== */
const Util = {

    toast: (msg, type = 'success') => {
        const host = document.getElementById('toastHost');
        const el = document.createElement('div');
        const iconMap = { success: 'check_circle', error: 'error', info: 'info', warn: 'warning' };
        el.className = `toast toast-${type}`;
        el.innerHTML = `
            <span class="material-symbols-rounded">${iconMap[type] || 'info'}</span>
            <div style="flex:1;">${msg}</div>
        `;
        host.appendChild(el);
        setTimeout(() => {
            el.classList.add('out');
            setTimeout(() => el.remove(), 260);
        }, 3400);
    },

    showLoad: (text = 'Processing') => {
        document.getElementById('loaderText').innerText = text;
        document.getElementById('loaderHost').classList.add('active');
    },

    hideLoad: () => {
        document.getElementById('loaderHost').classList.remove('active');
    },

    formatINR: (num) => {
        const n = parseFloat(num) || 0;
        return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    },

    formatDate: (iso) => {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '—';
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    },

    formatDateTime: (iso) => {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '—';
        return d.toLocaleString('en-IN', {
            day: '2-digit', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    },

    escape: (str) => {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    },

    initials: (name) => {
        if (!name) return 'C';
        const parts = String(name).trim().split(/\s+/);
        if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
        return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
    },

    animateCount: (id, targetVal) => {
        const el = document.getElementById(id);
        if (!el) return;
        const target = Math.round(parseFloat(targetVal) || 0);
        const start = parseInt(String(el.innerText).replace(/[^0-9]/g, ''), 10) || 0;
        if (start === target) { el.innerText = target; return; }
        const duration = 600;
        const t0 = performance.now();
        function frame(now) {
            const p = Math.min((now - t0) / duration, 1);
            const eased = 1 - Math.pow(1 - p, 4);
            const val = Math.round(start + (target - start) * eased);
            el.innerText = val;
            if (p < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    },

    validateEmail: (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim()),
    validatePhone: (phone) => /^[6-9]\d{9}$/.test(String(phone).trim()),

    calcEMI: (principal, annualRate, months) => {
        principal = Number(principal);
        annualRate = Number(annualRate);
        months = Number(months);

        if (!Number.isFinite(principal) || principal <= 0 ||
            !Number.isFinite(months) || months <= 0) {
            return { emi: 0, total: 0, interest: 0 };
        }

        if (!Number.isFinite(annualRate) || annualRate < 0) {
            return { emi: 0, total: 0, interest: 0 };
        }

        if (annualRate === 0) {
            const emi = principal / months;
            return {
                emi: Math.round(emi * 100) / 100,
                total: Math.round(principal * 100) / 100,
                interest: 0
            };
        }

        const r = (annualRate / 100) / 12;
        const pow = Math.pow(1 + r, months);
        const denominator = pow - 1;

        if (!Number.isFinite(pow) || denominator <= 0) {
            return { emi: 0, total: 0, interest: 0 };
        }

        const emiExact = principal * r * pow / denominator;
        const totalExact = emiExact * months;

        if (!Number.isFinite(emiExact) || !Number.isFinite(totalExact)) {
            return { emi: 0, total: 0, interest: 0 };
        }

        return {
            emi: Math.round(emiExact * 100) / 100,
            total: Math.round(totalExact * 100) / 100,
            interest: Math.max(0, Math.round((totalExact - principal) * 100) / 100)
        };
    }
};

/* ==========================================================================
   NAVIGATION
   ========================================================================== */
function navigate(screenId) {
    if (screenId === 'admin' && (!activeUser || String(activeUser.role || '').toLowerCase() !== 'admin' || !auth.currentUser)) {
        Util.toast('Admin access is restricted to authorized users.', 'error');
        return;
    }
    document.querySelectorAll('.view-screen').forEach(el => el.classList.add('hidden'));
    const target = document.getElementById('screen-' + screenId);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav-pill[data-nav]').forEach(p => {
        p.classList.toggle('active', p.dataset.nav === screenId);
    });

    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });

    if (screenId === 'dashboard') populateDashboard();
    if (screenId === 'myloans') { fetchMyLedger(); renderCustomerBookingRequests(); }
    if (screenId === 'admin') { fetchAdminLedger(); renderRatesStrip(); }
}

function openModal(id) {
    if (id === 'modal-settings') {
        if (!processingFeeLoaded) return Util.toast('Live processing fee is unavailable. Save is disabled until the saved value loads.', 'error');
        feeDraftOrigin = Number(globalProcessingFee);
        const input = document.getElementById('confFeeInput');
        if (input) input.value = String(globalProcessingFee);
    }
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
}
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
}
document.addEventListener('click', (e) => {
    if (e.target.classList && e.target.classList.contains('modal-overlay')) {
        e.target.classList.remove('active');
    }
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
    }
});

/* ==========================================================================
   PRINT — SINGLE PAGE LANDSCAPE DOSSIER
   ========================================================================== */
function printDossier() {
    const modal = document.getElementById('modal-details');
    if (!modal) return;

    document.body.classList.add('print-dossier');

    const cleanup = () => {
        document.body.classList.remove('print-dossier');
        window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    setTimeout(() => {
        window.print();
        setTimeout(cleanup, 4000);
    }, 80);
}

/* ==========================================================================
   GOOGLE AUTH
   ========================================================================== */
function applyUserAvatars(user) {
    const inner = document.getElementById('userAvatarInner');
    const badge = document.getElementById('avatarVerify');
    if (!user) {
        if (inner) inner.innerText = 'C';
        if (badge) badge.classList.remove('show');
        return;
    }
    const initial = (user.fullName || 'U').charAt(0).toUpperCase();
    const safeInitial = initial.replace(/[<>&"']/g, '');
    const photo = user.googlePhotoURL || '';

    if (inner) {
        if (photo) {
            const existingImg = inner.querySelector('img');
            if (existingImg && existingImg.getAttribute('src') === photo) {
                // already set — do nothing
            } else {
                inner.innerHTML = `<img src="${Util.escape(photo)}" alt="" referrerpolicy="no-referrer" onerror="this.remove();this.parentElement.textContent='${safeInitial}';">`;
            }
        } else {
            inner.innerText = safeInitial;
        }
    }
    if (badge) badge.classList.toggle('show', !!photo);

    const icon = document.getElementById('googleLinkIcon');
    const btn = document.getElementById('googleLinkBtn');
    if (icon && btn) {
        if (user.googleUid) {
            icon.textContent = 'verified';
            btn.classList.add('google-linked');
            btn.title = 'Google account linked — tap to manage';
        } else {
            icon.textContent = 'link';
            btn.classList.remove('google-linked');
            btn.title = 'Link Google Account';
        }
    }
}

function initializeFirebaseAuth() {
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
        .catch(err => console.warn('Auth persistence setup failed:', err));

    auth.onAuthStateChanged(async function(firebaseUser) {
        if (!firebaseUser) { disconnectRealtimeConfiguration(); return; }
        enableRealtimeConfiguration();
        if (googleAuthInProgress) return;

        if (activeUser) {
            if (!activeUser.googleUid || activeUser.googleUid !== firebaseUser.uid) {
                try { await auth.signOut(); } catch (e) {}
            }
            return;
        }
        await restoreGooglePlayCodeSession(firebaseUser);
    });
}

/* Full-scan lookup of PlayCode user by Google UID — no index needed */
function findPlayCodeUserByGoogleUid(uid) {
    if (!uid) return Promise.resolve(null);
    return db.ref('users').once('value').then(snap => {
        let found = null;
        snap.forEach(child => {
            const u = child.val();
            if (u && u.googleUid === uid && !found) found = u;
        });
        return found;
    });
}

async function restoreGooglePlayCodeSession(firebaseUser) {
    if (!firebaseUser || googleAuthRestoreInProgress) return;
    googleAuthRestoreInProgress = true;
    try {
        const matchedUser = await findPlayCodeUserByGoogleUid(firebaseUser.uid);
        if (activeUser) return;
        if (!matchedUser) return;

        if (matchedUser.adminLocked) {
            Util.toast('Account is locked. Contact Admin.', 'error');
            return;
        }
        if (matchedUser.lockedUntil && Date.now() < matchedUser.lockedUntil) {
            const mins = Math.ceil((matchedUser.lockedUntil - Date.now()) / 60000);
            Util.toast(`Account locked. Try again in ${mins} min(s).`, 'error');
            return;
        }

        await db.ref('users/' + matchedUser.accNo).update({
            lastLogin: new Date().toISOString(),
            failedAttempts: 0,
            lockCount: 0,
            lockedUntil: null,
            adminLocked: false
        }).catch(() => {});

        activeUser = matchedUser;
        enableRealtimeConfiguration();
        if (!activeUser.googlePhotoURL && firebaseUser.photoURL) {
            activeUser.googlePhotoURL = firebaseUser.photoURL;
        }

        db.ref('users/' + matchedUser.accNo).on('value', s => {
            if (s.exists()) {
                activeUser = s.val();
                const nameEl = document.getElementById('dashUserName');
                if (nameEl) nameEl.innerText = activeUser.fullName || 'Client';
                applyUserAvatars(activeUser);
            }
        });

        attachUserLoansListener(matchedUser.accNo);

        await computeLiveCreditScore();
        navigate('dashboard');
        Util.toast('Welcome back, ' + (matchedUser.fullName || 'Client') + '!', 'success');
    } catch (e) {
        console.warn('Google restore failed:', e);
    } finally {
        googleAuthRestoreInProgress = false;
    }
}

function handleGoogleAuthError(error) {
    const code = (error && error.code) ? error.code : '';
    let message = 'Google sign-in failed. Please try again.';
    switch (code) {
        case 'auth/popup-closed-by-user':
        case 'auth/cancelled-popup-request':
            message = 'Google sign-in popup was closed.'; break;
        case 'auth/popup-blocked':
            message = 'Popup was blocked. Please allow popups and try again.'; break;
        case 'auth/account-exists-with-different-credential':
            message = 'This email is already linked to another sign-in method.'; break;
        case 'auth/credential-already-in-use':
            message = 'This Google account is already linked to another account.'; break;
        case 'auth/network-request-failed':
            message = 'Network error. Check your connection and try again.'; break;
        case 'auth/user-cancelled':
            message = 'Google sign-in was cancelled.'; break;
        case 'auth/unauthorized-domain':
            message = 'This domain is not authorized for Google sign-in.'; break;
        case 'auth/operation-not-allowed':
            message = 'Google sign-in is not enabled for this project.'; break;
        default:
            console.warn('Google auth error:', error);
    }
    Util.toast(message, 'error');
}

async function googleSignIn() {
    if (googleAuthInProgress) return;
    googleAuthInProgress = true;
    const btn = document.getElementById('googleSignInBtn');
    if (btn) btn.disabled = true;
    Util.showLoad('Connecting to Google');

    try {
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        const result = await auth.signInWithPopup(googleProvider);
        const firebaseUser = result && result.user;
        if (!firebaseUser) throw new Error('No Google user returned');

        const matchedUser = await findPlayCodeUserByGoogleUid(firebaseUser.uid);
        if (!matchedUser) {
            Util.hideLoad();
            openModal('modal-google-link');
            return;
        }
        if (matchedUser.adminLocked) {
            Util.hideLoad();
            Util.toast('Account is locked. Contact Admin.', 'error');
            return;
        }
        if (matchedUser.lockedUntil && Date.now() < matchedUser.lockedUntil) {
            const mins = Math.ceil((matchedUser.lockedUntil - Date.now()) / 60000);
            Util.hideLoad();
            Util.toast(`Account locked. Try again in ${mins} min(s).`, 'error');
            return;
        }

        await db.ref('users/' + matchedUser.accNo).update({
            lastLogin: new Date().toISOString(),
            failedAttempts: 0,
            lockCount: 0,
            lockedUntil: null,
            adminLocked: false
        }).catch(() => {});

        activeUser = matchedUser;
        enableRealtimeConfiguration();
        activeUser.googleUid = firebaseUser.uid;
        activeUser.googleEmail = firebaseUser.email || '';
        if (!activeUser.googlePhotoURL && firebaseUser.photoURL) {
            activeUser.googlePhotoURL = firebaseUser.photoURL;
        }

        db.ref('users/' + matchedUser.accNo).on('value', s => {
            if (s.exists()) {
                activeUser = s.val();
                const nameEl = document.getElementById('dashUserName');
                if (nameEl) nameEl.innerText = activeUser.fullName || 'Client';
                applyUserAvatars(activeUser);
            }
        });

        attachUserLoansListener(matchedUser.accNo);

        await computeLiveCreditScore();
        Util.hideLoad();
        navigate('dashboard');
        Util.toast('Verified by Google · Welcome, ' + (matchedUser.fullName || 'Client') + '!', 'success');
    } catch (error) {
        Util.hideLoad();
        handleGoogleAuthError(error);
    } finally {
        googleAuthInProgress = false;
        if (btn) btn.disabled = false;
    }
}

async function linkGoogleAccount() {
    if (!activeUser) {
        Util.toast('Please sign in first.', 'warning');
        return;
    }
    if (activeUser.googleUid) {
        showManageGoogleModal();
        return;
    }
    if (googleAuthInProgress) return;
    googleAuthInProgress = true;
    Util.showLoad('Linking Google Account');

    try {
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        const result = await auth.signInWithPopup(googleProvider);
        const firebaseUser = result && result.user;
        if (!firebaseUser) throw new Error('No Google user returned');

        const existingUser = await findPlayCodeUserByGoogleUid(firebaseUser.uid);
        if (existingUser && existingUser.accNo !== activeUser.accNo) {
            Util.hideLoad();
            Util.toast('This Google account is already linked to another PlayCode account.', 'error');
            try { await auth.signOut(); } catch (e) {}
            return;
        }

        await db.ref('users/' + activeUser.accNo).update({
            googleUid: firebaseUser.uid,
            googleEmail: firebaseUser.email || '',
            googleDisplayName: firebaseUser.displayName || '',
            googlePhotoURL: firebaseUser.photoURL || '',
            googleLinkedAt: new Date().toISOString()
        });

        activeUser.googleUid = firebaseUser.uid;
        activeUser.googleEmail = firebaseUser.email || '';
        activeUser.googleDisplayName = firebaseUser.displayName || '';
        activeUser.googlePhotoURL = firebaseUser.photoURL || '';
        activeUser.googleLinkedAt = new Date().toISOString();

        applyUserAvatars(activeUser);
        Util.hideLoad();
        Util.toast('Google account linked successfully!', 'success');
    } catch (error) {
        Util.hideLoad();
        handleGoogleAuthError(error);
    } finally {
        googleAuthInProgress = false;
    }
}

let pendingGoogleCreateUser = null;

function escapeHtmlSafe(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function generatePlayCodeAccountNo() {
    return '2362' + String(Math.floor(100000 + Math.random() * 900000));
}

async function startGoogleAccountCreation() {
    if (googleAuthInProgress) return;
    googleAuthInProgress = true;
    Util.showLoad('Verifying Google account');
    try {
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        const result = await auth.signInWithPopup(googleProvider);
        const fbUser = result && result.user;
        if (!fbUser) throw new Error('No Google user returned');

        const existing = await findPlayCodeUserByGoogleUid(fbUser.uid);
        if (existing) {
            Util.hideLoad();
            Util.toast('This Google account is already linked to a PlaycodeX account. Use Continue with Google.', 'warning');
            return;
        }

        pendingGoogleCreateUser = fbUser;
        const card = document.getElementById('googleCreateIdentityCard');
        if (card) {
            const photo = fbUser.photoURL
                ? `<img src="${escapeHtmlSafe(fbUser.photoURL)}" style="width:42px;height:42px;border-radius:50%;object-fit:cover;">`
                : '<span class="material-symbols-rounded" style="font-size:28px;">account_circle</span>';
            card.innerHTML =
                `${photo}<div><div class="minor-alert-title">${escapeHtmlSafe(fbUser.displayName || 'Google User')}</div>` +
                `<div class="minor-alert-text">${escapeHtmlSafe(fbUser.email || '')}</div>` +
                `<div class="minor-alert-text">UID: ${escapeHtmlSafe(fbUser.uid)}</div></div>`;
        }
        document.getElementById('googleCreateSar').value = '';
        document.getElementById('googleCreateSarConfirm').value = '';
        Util.hideLoad();
        openModal('modal-google-create');
    } catch (e) {
        Util.hideLoad();
        handleGoogleAuthError(e);
    } finally {
        googleAuthInProgress = false;
    }
}

async function completeGoogleAccountCreation() {
    if (!pendingGoogleCreateUser) {
        Util.toast('Please verify your Google account first.', 'warning');
        return;
    }

    const sar = String(document.getElementById('googleCreateSar').value || '').trim();
    const confirmSar = String(document.getElementById('googleCreateSarConfirm').value || '').trim();
    if (!sar || sar.length < 4) return Util.toast('Enter a valid SAR number.', 'error');
    if (sar !== confirmSar) return Util.toast('SAR numbers do not match.', 'error');

    const fbUser = pendingGoogleCreateUser;
    Util.showLoad('Creating PlaycodeX account');

    try {
        let created = false;
        let createdAcc = null;

        for (let attempt = 0; attempt < 8 && !created; attempt++) {
            const accNo = generatePlayCodeAccountNo();
            const snap = await db.ref('users/' + accNo).once('value');
            if (snap.exists()) continue;

            const userData = {
                accNo,
                fullName: fbUser.displayName || 'Google User',
                email: fbUser.email || '',
                googleUid: fbUser.uid,
                googleEmail: fbUser.email || '',
                googleDisplayName: fbUser.displayName || '',
                googlePhotoURL: fbUser.photoURL || '',
                googleLinkedAt: new Date().toISOString(),
                sarNo: sar,
                role: 'user',
                balance: 0,
                creditScore: 283,
                createdAt: new Date().toISOString(),
                failedAttempts: 0,
                lockCount: 0,
                lockedUntil: null,
                adminLocked: false
            };

            await db.ref('users/' + accNo).set(userData);
            activeUser = userData;
            enableRealtimeConfiguration();
            createdAcc = accNo;
            created = true;
        }

        if (!created) throw new Error('Could not generate an available account number. Please try again.');

        pendingGoogleCreateUser = null;
        closeModal('modal-google-create');
        Util.hideLoad();
        attachUserLoansListener(activeUser.accNo);
        navigate('dashboard');
        await computeLiveCreditScore().catch(() => {});
        Util.toast('Account created successfully. Account No: ' + createdAcc, 'success');
    } catch (e) {
        Util.hideLoad();
        Util.toast('Account creation failed: ' + (e.message || e), 'error');
    }
}

function cancelGoogleCreateFlow() {
    pendingGoogleCreateUser = null;
    closeModal('modal-google-create');
}

function showManageGoogleModal() {
    if (!activeUser || !activeUser.googleUid) return;
    const emailEl = document.getElementById('manageGoogleEmail');
    const atEl = document.getElementById('manageGoogleLinkedAt');
    if (emailEl) emailEl.textContent = activeUser.googleEmail || 'Linked';
    if (atEl) {
        atEl.textContent = activeUser.googleLinkedAt
            ? 'Linked on ' + new Date(activeUser.googleLinkedAt).toLocaleString()
            : '';
    }
    openModal('modal-manage-google');
}

async function unlinkGoogleAccount() {
    if (!activeUser) return;
    if (!activeUser.googleUid) { Util.toast('No Google account linked.', 'warning'); return; }
    if (!confirm('Unlink Google account from this PlayCode account?')) return;

    try {
        await db.ref('users/' + activeUser.accNo).update({
            googleUid: null,
            googleEmail: null,
            googleDisplayName: null,
            googlePhotoURL: null,
            googleLinkedAt: null
        });
        delete activeUser.googleUid;
        delete activeUser.googleEmail;
        delete activeUser.googleDisplayName;
        delete activeUser.googlePhotoURL;
        delete activeUser.googleLinkedAt;

        try { if (auth.currentUser) await auth.signOut(); } catch (e) {}

        closeModal('modal-manage-google');
        applyUserAvatars(activeUser);
        Util.toast('Google account unlinked.', 'success');
    } catch (e) {
        Util.toast('Failed to unlink: ' + e.message, 'error');
    }
}

function handleGoogleLinkClick() {
    if (!activeUser) return;
    if (activeUser.googleUid) {
        showManageGoogleModal();
    } else {
        linkGoogleAccount();
    }
}

function googleLinkGoToWorkspace() {
    window.open('https://playcodeindia.github.io/Balance', '_blank', 'noopener');
}

/* ==========================================================================
   LOGIN FLOW
   ========================================================================== */
function toggleLoginMode(mode) {
   const options = document.getElementById('login-options');
   const customer = document.getElementById('customer-auth');
   const admin = document.getElementById('admin-auth');
   if (options) options.classList.remove('hidden');
   if (customer) customer.classList.add('hidden');
   if (admin) admin.classList.add('hidden');
}

function showAdminModal() {
   openModal('modal-google-admin');
}

async function adminGoogleLogin() {
   if (googleAuthInProgress) return;
   googleAuthInProgress = true;
   Util.showLoad('Verifying admin access');
   try {
       await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
       const result = await auth.signInWithPopup(googleProvider);
       const fbUser = result && result.user;
       if (!fbUser) throw new Error('No Google user returned');

       const user = await findPlayCodeUserByGoogleUid(fbUser.uid);
       if (!user || String(user.role || '').toLowerCase() !== 'admin') {
           await auth.signOut().catch(() => {});
           throw new Error('This Google account is not authorized as an admin.');
       }

       activeUser = user;
       enableRealtimeConfiguration();
       window.currentAdmin = true;
       closeModal('modal-google-admin');
       Util.hideLoad();
       navigate('admin');
       Util.toast('Admin access granted.', 'success');
   } catch (e) {
       Util.hideLoad();
       Util.toast(e.message || 'Admin Google sign-in failed.', 'error');
   } finally {
       googleAuthInProgress = false;
   }
}

function logout() {
    clearConsumerBookingVerification();
    if (customerBookingRequestsRef) { try { customerBookingRequestsRef.off(); } catch (_) {} }
    if (customerBookingConsentsRef) { try { customerBookingConsentsRef.off(); } catch (_) {} }
    customerBookingConsentsRef = null;
    customerBookingConsentCache = {};
    customerBookingRequestsRef = null;
    customerBookingRequestCache = {};
    activeUser = null;
    window.currentAdmin = false;
    if (userLoansListenerRef) { try { userLoansListenerRef.off(); } catch (_) {} }
    if (adminLedgerListenerRef) { try { adminLedgerListenerRef.off(); } catch (_) {} }
    userLoansListenerRef = null;
    adminLedgerListenerRef = null;
    disconnectRealtimeConfiguration();
    cachedUserLoans = [];
    try { if (auth.currentUser) auth.signOut().catch(() => {}); } catch (e) {}
    applyUserAvatars(null);
    navigate('login');
    toggleLoginMode('options');
    closeModal('modal-google-create');
    closeModal('modal-google-link');
    closeModal('modal-google-admin');
    Util.toast('Session terminated securely.', 'info');
}

/* ==========================================================================
   TRUST SCORE ENGINE
   ========================================================================== */
function getCreditLimit() {
    if (userCreditScore >= 600) return 20000;
    if (userCreditScore >= 500) return 5000;
    if (userCreditScore >= 400) return 2500;
    return 1000;
}
function getScoreTier(score) {
    if (score <= 200) return { label: 'Needs Improvement', cls: 'tier-poor', color: '#EF4444' };
    if (score <= 400) return { label: 'Fair Standing', cls: 'tier-fair', color: '#F59E0B' };
    if (score <= 500) return { label: 'Good Standing', cls: 'tier-good', color: '#10B981' };
    return { label: 'Excellent Standing', cls: 'tier-excellent', color: '#3B82F6' };
}
function updateScoreRing(score) {
    const ring = document.getElementById('dynamicScoreRing');
    if (!ring) return;
    const tier = getScoreTier(score);
    const min = 100, max = 800;
    const pct = Math.max(0, Math.min(100, ((score - min) / (max - min)) * 100));
    ring.style.background =
        `conic-gradient(from 180deg, ${tier.color} 0%, ${tier.color} ${pct}%, #16203A ${pct}%, #16203A 100%)`;
    ring.style.boxShadow = `0 20px 44px -14px rgba(0,0,0,.8), 0 0 42px ${tier.color}30`;
    const tierEl = document.getElementById('uiScoreTier');
    if (tierEl) {
        tierEl.className = 'score-tier ' + tier.cls;
        tierEl.innerText = tier.label;
    }
}

/* ---- Recent list rendering ---- */
function recentIconFor(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'pending') return 'hourglass_top';
    if (s === 'approved') return 'verified';
    if (s === 'rejected') return 'cancel';
    if (s === 'settled') return 'handshake';
    if (s === 'completed') return 'task_alt';
    return 'description';
}
function recentIconClassFor(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'pending') return 'am';
    if (s === 'approved') return 'bl';
    if (s === 'rejected') return 'rd';
    if (s === 'settled') return 'vi';
    if (s === 'completed') return 'em';
    return '';
}

function renderDashboardRecent(rows) {
    const host = document.getElementById('dashRecentList');
    if (!host) return;
    const list = (rows || []).slice(0, 5);

    if (!list.length) {
        host.innerHTML = `
            <div class="empty-state">
                <span class="material-symbols-rounded">description</span>
                <h4>No applications yet</h4>
                <p>Submit a loan application to get started.</p>
            </div>`;
        return;
    }

    host.innerHTML = list.map(l => `
        <div class="recent-row">
            <div class="recent-icon ${recentIconClassFor(l.status)}">
                <span class="material-symbols-rounded">${recentIconFor(l.status)}</span>
            </div>
            <div class="recent-main">
                <div class="recent-title">${Util.escape(l.type || 'Contract')} Facility · ${Util.formatINR(l.amount)}</div>
                <div class="recent-meta">${Util.escape(l.loanId || '')} · ${Util.escape(l.tenure)}M @ ${Number(l.interestRate || 0).toFixed(2)}% · ${Util.formatDate(l.appliedDate)}</div>
            </div>
            <span class="chip chip-${String(l.status || '').toLowerCase()}">${Util.escape(l.status || '')}</span>
        </div>
    `).join('');
}

/* ---- Apply user loan stats (all statuses) ---- */
function applyUserLoanStats(rows) {
    const list = Array.isArray(rows) ? rows : [];
    let completed = 0, settled = 0, active = 0, pending = 0, rejected = 0;
    let outstanding = 0, late = 0;
    let overrideScore = null;

    list.forEach(l => {
        const st = String(l.status || '');
        if (st === 'Completed') completed++;
        if (st === 'Settled') settled++;
        if (st === 'Pending') pending++;
        if (st === 'Rejected') rejected++;
        if (l.latePayments) late += Number(l.latePayments) || 0;
        if (l.isActive) {
            active++;
            outstanding += (Number(l.emi) || 0) * (Number(l.remainingEMIs) || 0);
        }
        if (l.creditScoreOverride) overrideScore = Number(l.creditScoreOverride);
    });

    if (overrideScore) userCreditScore = overrideScore;
    else userCreditScore = Math.max(100, Math.min(800, 283 + (completed * 100) + (settled * 40) - (late * 50)));

    Util.animateCount('uiCreditScore', userCreditScore);

    const limitEl = document.getElementById('uiCreditLimit');
    if (limitEl) limitEl.innerText = Util.formatINR(getCreditLimit());
    const heroLimit = document.getElementById('heroCreditLimit');
    if (heroLimit) heroLimit.textContent = Util.formatINR(getCreditLimit());

    Util.animateCount('uiActiveLoans', active);
    Util.animateCount('uiPendingLoans', pending);
    Util.animateCount('uiRejectedLoans', rejected);
    Util.animateCount('uiSettledLoans', settled + completed);
    Util.animateCount('uiTotalApplications', list.length);

    const outEl = document.getElementById('uiTotalOutstanding');
    if (outEl) outEl.innerText = Util.formatINR(outstanding);

    const feeEl = document.getElementById('uiProcessingFee');
    if (feeEl) feeEl.innerText = processingFeeLoaded ? Util.formatINR(globalProcessingFee) : 'Loading…';

    setTimeout(() => updateScoreRing(userCreditScore), 80);

    renderDashboardRecent(list);
    updateMyLoansFilterCounts(list);
    renderMyLoansTable(list, myLoansCurrentFilter);
}

/* Realtime listener for user's loans — full scan, no index needed */
function attachUserLoansListener(accNo) {
    if (userLoansListenerRef) {
        try { userLoansListenerRef.off(); } catch (e) {}
        userLoansListenerRef = null;
    }
    if (!accNo) return;
    attachCustomerBookingRequestsListener(accNo);

    userLoansListenerRef = db.ref('loans');
    userLoansListenerRef.on('value', snap => {
        const rows = [];
        if (snap.exists()) {
            snap.forEach(child => {
                const l = child.val() || {};
                if (String(l.accNo) === String(accNo) || (activeUser && l.uid && String(l.uid) === String(getFirebaseUid()))) {
                    rows.push(Object.assign({ _key: child.key }, l));
                }
            });
        }
        rows.sort((a, b) => new Date(b.appliedDate || 0) - new Date(a.appliedDate || 0));
        cachedUserLoans = rows;
        applyUserLoanStats(rows);
    }, err => console.warn('Loans listener failed:', err));
}

async function computeLiveCreditScore() {
    if (!activeUser) return;
    try {
        const snap = await db.ref('loans').once('value');
        const rows = [];
        if (snap.exists()) {
            snap.forEach(child => {
                const l = child.val() || {};
                if (String(l.accNo) === String(activeUser.accNo) || (l.uid && String(l.uid) === String(getFirebaseUid()))) {
                    rows.push(Object.assign({ _key: child.key }, l));
                }
            });
        }
        rows.sort((a, b) => new Date(b.appliedDate || 0) - new Date(a.appliedDate || 0));
        cachedUserLoans = rows;
        applyUserLoanStats(rows);
    } catch (err) {
        console.error('Score computation failed', err);
    }
}

function populateDashboard() {
    if (activeUser) {
        const nameEl = document.getElementById('dashUserName');
        if (nameEl) nameEl.innerText = activeUser.fullName || 'Client';
        const heroName = document.getElementById('heroUserName');
        if (heroName) heroName.textContent = String(activeUser.fullName || 'Client').trim().split(/\s+/)[0];
        applyUserAvatars(activeUser);
    }
    updateConfigHealth();
    computeLiveCreditScore();
    updateProductRates();
}

/* ==========================================================================
   PRODUCT RATE DISPLAY
   ========================================================================== */
function updateProductRates() {
    const keys = Object.keys(interestMatrix).map(Number).sort((a, b) => a - b);
    if (!keys.length) return;

    const minRate  = Number(interestMatrix[keys[0]]);
    const maxTenure = keys[keys.length - 1];
    const rateText = minRate.toFixed(2).replace(/\.00$/, '') + '%';
    const tenText = maxTenure + 'M';

    ['prodRatePersonal', 'prodRateBusiness', 'prodRateEmergency'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerText = rateText;
    });
    ['prodTenurePersonal', 'prodTenureBusiness', 'prodTenureEmergency'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerText = tenText;
    });
}

/* ==========================================================================
   FIREBASE SETTINGS LISTENERS — attach AFTER authenticated session
   Compatible paths: adminSettings/processingFee, adminSettings/interestMatrix
   No automatic writes. Never replace persisted rates with defaults.
   ========================================================================== */
function updateConfigHealth() {
    const ready = processingFeeLoaded;
    const fmt = ready ? Util.formatINR(globalProcessingFee) : (processingFeeError ? 'Unavailable' : 'Loading…');
    const dash = document.getElementById('uiProcessingFee');
    if (dash) dash.textContent = fmt;
    const inp = document.getElementById('confFeeInput');
    if (inp && ready && document.activeElement !== inp) inp.value = String(globalProcessingFee);
    if (inp) inp.disabled = !ready;
    const statusText = !ready ? (processingFeeError ? 'Could not load saved fee — no changes can be submitted.' : 'Loading the saved fee from Firebase…')
      : processingFeeSource === 'saved' ? 'Live processing fee loaded from Firebase.' : 'No saved fee — using the original ₹249 default. Save to configure.';
    for (const id of ['feeLiveStatus', 'adminFeeStatus']) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.dataset.state = ready ? 'ready' : (processingFeeError ? 'error' : 'loading');
        const txt = el.querySelector('span:last-child');
        if (txt) txt.textContent = statusText;
    }
    const rates = document.getElementById('dashRateStatus');
    if (rates) rates.textContent = interestRatesLoaded ? 'Loaded from Firebase' : 'Unavailable / loading';
    const submit = document.getElementById('btnSignContract');
    if (submit && !submit.dataset.writing) submit.disabled = !ready || !interestRatesLoaded;
}
function applyFeeSnapshot(snap) {
    let candidate;
    if (snap.exists()) {
        // Preserve exact 0 and decimal settings; never use `||` for a configured fee.
        candidate = Number.parseFloat(snap.val());
        if (!Number.isFinite(candidate) || candidate < 0) {
            processingFeeLoaded = false;
            processingFeeError = new Error('Invalid processing fee in Firebase');
            updateConfigHealth();
            return;
        }
        processingFeeSource = 'saved';
    } else {
        candidate = DEFAULT_PROCESSING_FEE;
        processingFeeSource = 'default';
    }
    globalProcessingFee = Math.round((candidate + Number.EPSILON) * 100) / 100;
    processingFeeLoaded = true;
    processingFeeError = null;
    updateConfigHealth();
    calcEMI();
}
function applyInterestSnapshot(snap) {
    try {
        if (!snap.exists()) {
            interestRatesLoaded = false;
            interestMatrix = {};
            throw new Error('No interest matrix exists in Firebase. An admin must configure it.');
        }
        const stored = snap.val();
        if (!stored || typeof stored !== 'object') throw new Error('Invalid saved interest matrix.');
        const next = {};
        for (const [key, value] of Object.entries(stored)) {
            const tenure = Number(key), rate = Number.parseFloat(value);
            if (Number.isInteger(tenure) && tenure > 0 && tenure <= 60 && Number.isFinite(rate) && rate >= 0 && rate <= 60) next[tenure] = rate;
        }
        if (!Object.keys(next).length) throw new Error('No valid interest rates are configured.');
        interestMatrix = next;
        interestRatesLoaded = true;
        renderRatesStrip();
        buildSimTenureOptions();
        updateProductRates();
        const application = document.getElementById('screen-application');
        if (application && !application.classList.contains('hidden')) {
            if (appSelectedTenure !== null && interestMatrix[appSelectedTenure] !== undefined) appSelectedInterest = Number(interestMatrix[appSelectedTenure]);
            else { appSelectedTenure = null; appSelectedInterest = null; }
            buildTenureCards();
            calcEMI();
        }
        updateConfigHealth();
        if (interestRatesLoadResolve) {
            interestRatesLoadResolve(interestMatrix);
            interestRatesLoadResolve = null; interestRatesLoadReject = null;
        }
    } catch (err) {
        interestRatesLoaded = false;
        console.error('Interest configuration error:', err);
        renderRatesStrip(); updateConfigHealth();
        if (interestRatesLoadReject) {
            interestRatesLoadReject(err);
            interestRatesLoadReject = null; interestRatesLoadResolve = null;
        }
    }
}
function enableRealtimeConfiguration() {
    if (!auth.currentUser || configSubscriptionsActive) return;
    configSubscriptionsActive = true;
    processingFeeLoaded = false; processingFeeError = null;
    interestRatesLoaded = false;
    interestRatesLoadPromise = new Promise((resolve, reject) => {
        interestRatesLoadResolve = resolve; interestRatesLoadReject = reject;
    });
    interestRatesLoadPromise.catch(() => {}); // prevent unhandled rejection while retaining waitForInterestRates
    configFeeRef = db.ref('adminSettings/processingFee');
    configRatesRef = db.ref('adminSettings/interestMatrix');
    updateConfigHealth();
    configFeeRef.on('value', applyFeeSnapshot, err => {
        processingFeeLoaded = false; processingFeeError = err || new Error('Permission denied');
        console.error('Processing fee read failed:', err);
        updateConfigHealth();
    });
    configRatesRef.on('value', applyInterestSnapshot, err => {
        interestRatesLoaded = false;
        console.error('Interest rate read failed:', err);
        renderRatesStrip(); updateConfigHealth();
        if (interestRatesLoadReject) { interestRatesLoadReject(err); interestRatesLoadReject=null; interestRatesLoadResolve=null; }
    });
}
function disconnectRealtimeConfiguration() {
    if (configFeeRef) { try { configFeeRef.off(); } catch (_) {} }
    if (configRatesRef) { try { configRatesRef.off(); } catch (_) {} }
    configFeeRef = null; configRatesRef = null;
    configSubscriptionsActive = false;
    processingFeeLoaded = false; interestRatesLoaded = false;
    globalProcessingFee = null;
    processingFeeSource = 'loading'; processingFeeError = null;
    updateConfigHealth();
}

/* ==========================================================================
   APPLICATION FLOW
   ========================================================================== */
function openApplyMenu() {
    if (!activeUser) { Util.toast('Please sign in first.', 'error'); return; }
    startLoanFlow('Personal');
}

function startLoanFlow(type) {
    if (!activeUser) { Util.toast('Please sign in first.', 'error'); return; }
    clearConsumerBookingVerification();
    consumerBookingEnabled = false;
    consumerBookingTarget = null;
    const adminBookingRoot = document.getElementById('adminConsumerBooking');
    const adminAllowed = isAdminBookingSession();
    if (adminBookingRoot) adminBookingRoot.hidden = !adminAllowed;
    const bookingToggle = document.getElementById('consumerBookingToggle');
    if (bookingToggle) bookingToggle.checked = false;
    const content = document.getElementById('consumerBookingContent');
    if (content) content.hidden = true;
    const lookup = document.getElementById('bookingAccountNumber');
    if (lookup) lookup.value = '';
    const fetched = document.getElementById('bookingFetchedProfile');
    if (fetched) fetched.hidden = true;
    const verify = document.getElementById('bookingVerifyActions');
    if (verify) verify.hidden = true;
    document.getElementById('appFullName').readOnly = false;
    document.getElementById('appEmail').readOnly = false;
    updateBookingContinueButton();
    appLoanType = type;
    const typeLabel = document.getElementById('appTypeLabel');
    if (typeLabel) typeLabel.innerText = type + ' Facility';

    document.getElementById('appFullName').value = activeUser.fullName || '';
    document.getElementById('appAmount').value = '';
    document.getElementById('appAge').value = '';
    document.getElementById('appPhone').value = '';
    document.getElementById('appEmail').value = activeUser.email || '';
    document.getElementById('appAddress').value = '';
    document.getElementById('appPin').value = '';
    document.getElementById('appGuardianName').value = '';
    document.getElementById('appGuardianEmail').value = '';
    document.getElementById('appGuardianPhone').value = '';
    document.getElementById('guardianBlock').hidden = true;
    document.getElementById('guardianBlock').classList.remove('open');
    ['appFullName','appAge','appPhone','appEmail','appAddress','appGuardianName','appGuardianEmail','appGuardianPhone']
        .forEach(id => setFieldInvalid(id, false));
    document.getElementById('appMaxLimit').innerText = getCreditLimit().toLocaleString('en-IN');

    appSelectedTenure = null;
    appSelectedInterest = null;

    appFeeMode = 'upfront';
    document.querySelectorAll('.fee-mode-card').forEach(c => {
        c.classList.toggle('selected', c.dataset.mode === 'upfront');
    });

    buildTenureCards();
    calcEMI();
    navigate('application');
    proceedToStep(1);
}

function buildTenureCards() {
    const container = document.getElementById('tenureContainer');
    if (!container) return;

    if (!interestRatesLoaded) {
        container.innerHTML = '<div class="text-muted fs-13">Loading interest rates from Firebase…</div>';
        return;
    }

    container.innerHTML = '';
    const keys = Object.keys(interestMatrix)
        .map(Number)
        .filter(Number.isFinite)
        .sort((a, b) => a - b);

    if (!keys.length) {
        container.innerHTML = '<div class="text-muted fs-13">No tenure matrix configured.</div>';
        return;
    }

    keys.forEach(m => {
        const rate = Number(interestMatrix[m]);
        if (!Number.isFinite(rate)) return;

        const card = document.createElement('div');
        card.className = 'tenure-card' + (Number(appSelectedTenure) === m ? ' selected' : '');
        card.dataset.tenure = m;
        card.innerHTML = `
            <div class="tenure-dur">${m}M</div>
            <div class="tenure-rate">${rate.toFixed(2)}%</div>
        `;
        card.onclick = () => selectTenure(m, card);
        container.appendChild(card);
    });
}

function selectFeeMode(mode, el) {
    appFeeMode = (mode === 'emi') ? 'emi' : 'upfront';
    document.querySelectorAll('.fee-mode-card').forEach(c => c.classList.remove('selected'));
    if (el) el.classList.add('selected');
    calcEMI();
}

function handleAgeChange() {
    const ageInput = document.getElementById('appAge');
    const block = document.getElementById('guardianBlock');
    if (!ageInput || !block) return;
    const value = ageInput.value.trim();
    const age = Number(value);
    const requiresGuardian = value !== '' && Number.isInteger(age) && age >= 16 && age < 18;
    block.hidden = !requiresGuardian;
    block.classList.toggle('open', requiresGuardian);
    ageInput.setAttribute('aria-expanded', String(requiresGuardian));
    setFieldInvalid('appAge', false);
    // Keep typed guardian data during editing; only include it in a 16–17 application.
}

function setFieldInvalid(id, invalid, message = '') {
    const el = document.getElementById(id);
    if (!el) return;
    const group = el.closest('.form-group');
    if (!group) return;
    group.classList.toggle('invalid', !!invalid);
    if (invalid) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
    let hint = group.querySelector('.field-error-inline');
    if (invalid && message) {
        if (!hint) {
            hint = document.createElement('p');
            hint.className = 'field-error-inline';
            hint.setAttribute('role', 'alert');
            group.appendChild(hint);
        }
        hint.textContent = message;
    } else if (hint) {
        hint.remove();
    }
}

function proceedToStep(num) {
    if (num === 2) {
        if (consumerBookingEnabled && (!isAdminBookingSession() || !consumerBookingTarget || !consumerBookingRequestId || !consumerBookingApproved)) {
            Util.toast('Customer in-app code confirmation and authorization are required before continuing.', 'error');
            return;
        }
        const name = document.getElementById('appFullName').value.trim();
        const ageRaw = document.getElementById('appAge').value.trim();
        const age = Number(ageRaw);
        const ageIsValid = ageRaw !== '' && Number.isInteger(age) && age >= 16 && age <= 99;
        const phone = document.getElementById('appPhone').value.trim();
        const email = document.getElementById('appEmail').value.trim();
        const address = document.getElementById('appAddress').value.trim();
        const issues = [];

        ['appFullName','appAge','appPhone','appEmail','appAddress','appGuardianName','appGuardianEmail','appGuardianPhone']
            .forEach(id => setFieldInvalid(id, false));
        handleAgeChange();
        function requireField(id, valid, message) {
            if (valid) return;
            setFieldInvalid(id, true, message);
            issues.push({id, message});
        }
        requireField('appFullName', name.length >= 3, 'Enter your full legal name.');
        requireField('appAge', ageIsValid && (!consumerBookingEnabled || age >= 18), consumerBookingEnabled ? 'Admin-assisted loan booking is available for adult applicants only.' : 'Enter an age between 16 and 99. Applicants aged 16–17 need guardian review.');
        requireField('appPhone', Util.validatePhone(phone), 'Enter a valid 10-digit mobile number.');
        requireField('appEmail', Util.validateEmail(email), 'Enter a valid email address.');
        requireField('appAddress', address.length >= 8, 'Enter a complete residential address.');

        if (ageIsValid && age < 18) {
            const gName = document.getElementById('appGuardianName').value.trim();
            const gEmail = document.getElementById('appGuardianEmail').value.trim();
            const gPhone = document.getElementById('appGuardianPhone').value.trim();
            requireField('appGuardianName', gName.length >= 3, 'Parent or guardian full legal name is required.');
            requireField('appGuardianEmail', Util.validateEmail(gEmail), 'Enter a valid guardian email address.');
            requireField('appGuardianPhone', Util.validatePhone(gPhone), 'Enter a valid 10-digit guardian contact number.');
        }
        if (issues.length) {
            const first = document.getElementById(issues[0].id);
            if (first) {
                first.scrollIntoView({behavior: 'smooth', block: 'center'});
                first.focus({preventScroll: true});
            }
            Util.toast(issues.length === 1 ? issues[0].message : `Please correct ${issues.length} highlighted fields.`, 'error');
            return;
        }
    }

    document.querySelectorAll('.step').forEach((el, i) => {
        el.classList.remove('active', 'completed');
        if (i + 1 === num) el.classList.add('active');
        else if (i + 1 < num) el.classList.add('completed');
    });
    document.querySelectorAll('.form-section').forEach(el => el.classList.remove('active'));
    const sec = document.getElementById('sec-' + num);
    if (sec) sec.classList.add('active');

    const stepper = document.getElementById('appStepper');
    if (stepper) stepper.dataset.progress = num;
    if (sec) sec.scrollIntoView({behavior:'smooth',block:'start'});
}

async function verifyFormPIN() {
    const entry = String(document.getElementById('appPin').value || '').trim();
    if (!activeUser || !auth.currentUser) return Util.toast('Please sign in again.', 'error');
    if (entry.length < 4) return Util.toast('Enter your security PIN or SAR credential.', 'error');
    try {
        const snap = await db.ref('users/' + activeUser.accNo).once('value');
        if (!snap.exists()) throw new Error('Account could not be verified.');
        const current = snap.val();
        if (String(current.googleUid || '') !== String(auth.currentUser.uid || '')) throw new Error('Account ownership could not be verified.');
        const expected = current.pin !== undefined && current.pin !== null && current.pin !== '' ? current.pin : current.sarNo;
        if (!expected || String(expected) !== entry) throw new Error('Incorrect security PIN / SAR.');
        document.getElementById('appPin').value = '';
        proceedToStep(3);
    } catch (err) { Util.toast(err.message || 'Could not verify account.', 'error'); }
}

function selectTenure(months, cardEl) {
    if (!interestRatesLoaded) {
        Util.toast('Interest rates are still loading. Please wait.', 'error');
        return;
    }

    const tenure = Number(months);
    const rate = Number(interestMatrix[tenure]);

    if (!Number.isInteger(tenure) || tenure <= 0 || !Number.isFinite(rate) || rate < 0) {
        Util.toast('Invalid interest rate for the selected tenure.', 'error');
        return;
    }

    appSelectedTenure = tenure;
    appSelectedInterest = rate;

    document.querySelectorAll('.tenure-card').forEach(c => c.classList.remove('selected'));
    if (cardEl) cardEl.classList.add('selected');
    calcEMI();
}

function calcEMI() {
    const amount = Number(document.getElementById('appAmount')?.value || 0);
    const labels = { recFee: '—', recEmi: '—', recInterest: '₹0', recSubtotal: '₹0', recPrincipal: '₹0', recTotal: '₹0' };
    const feeLabel = document.getElementById('recFeeLabel');
    if (feeLabel) feeLabel.textContent = appFeeMode === 'emi' ? 'Processing fee (spread across EMIs)' : 'Processing fee (paid upfront)';
    const sumNote = document.getElementById('calcSummaryNote');
    if (sumNote) sumNote.textContent = appFeeMode === 'emi'
        ? 'The processing fee is split equally across EMIs without additional fee interest; the total payable includes it once.'
        : 'Processing fee is paid separately upfront, not added to the EMI. Total payable includes this fee once.';
    const validFee = processingFeeLoaded && Number.isFinite(globalProcessingFee) && globalProcessingFee >= 0;
    labels.recFee = validFee ? Util.formatINR(globalProcessingFee) : 'Loading…';
    let result = { emi: 0, interest: 0, subtotal: 0, gross: 0, rate: 0 };
    const tenure = Number(appSelectedTenure);
    const rate = Number(interestMatrix[tenure]);
    if (validFee && interestRatesLoaded && Number.isFinite(amount) && amount > 0 && Number.isInteger(tenure) && tenure > 0 && Number.isFinite(rate) && rate >= 0) {
        const base = Util.calcEMI(amount, rate, tenure);
        if (Number.isFinite(base.emi) && base.emi > 0 && Number.isFinite(base.total) && Number.isFinite(base.interest)) {
            const fee = globalProcessingFee;
            const feePerEMI = appFeeMode === 'emi' ? fee / tenure : 0;
            // Legacy ledger totals are retained; each fee is counted only once.
            const emi = Math.round((base.emi + feePerEMI) * 100) / 100;
            const subtotal = base.total;
            const gross = Math.round((subtotal + fee) * 100) / 100;
            result = { emi, interest: base.interest, subtotal, gross, rate, principal: amount, tenure, processingFee: fee, feeMode: appFeeMode, feePerEMI, upfrontFee: appFeeMode === 'upfront' ? fee : 0, repaymentTotal: appFeeMode === 'upfront' ? subtotal : gross };
            labels.recPrincipal = Util.formatINR(amount);
            labels.recEmi = Util.formatINR(emi);
            labels.recInterest = Util.formatINR(base.interest);
            labels.recSubtotal = Util.formatINR(subtotal);
            labels.recTotal = Util.formatINR(gross);
        }
    }
    for (const [id, value] of Object.entries(labels)) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    }
    const ratePreview = document.getElementById('emiRatePreview');
    const tenurePreview = document.getElementById('emiTenurePreview');
    const modePreview = document.getElementById('emiModePreview');
    const emiHint = document.getElementById('emiPreviewHint');
    const ready = Number.isFinite(result.emi) && result.emi > 0;
    if (ratePreview) ratePreview.textContent = interestRatesLoaded && Number.isFinite(rate) && rate >= 0 && Number.isInteger(tenure) && tenure > 0 ? `${rate.toFixed(2)}% p.a.` : '—';
    if (tenurePreview) tenurePreview.textContent = Number.isInteger(tenure) && tenure > 0 ? `${tenure} months` : '—';
    if (modePreview) modePreview.textContent = appFeeMode === 'emi' ? 'With EMI' : 'Upfront';
    if (emiHint) emiHint.textContent = !processingFeeLoaded || !interestRatesLoaded
        ? 'Loading the saved loan rates and processing fee…'
        : ready
            ? appFeeMode === 'emi'
                ? 'Includes the processing fee divided across instalments. Final terms are subject to review.'
                : 'Processing fee is separate and not included in this monthly amount. Final terms are subject to review.'
            : 'Enter the loan amount and select a tenure to see your monthly estimate.';
    updateConfigHealth();
    return result;
}

async function waitForInterestRates() {
    if (interestRatesLoaded) return interestMatrix;
    if (!interestRatesLoadPromise) {
        throw new Error('Interest rate service is not initialized.');
    }
    return await interestRatesLoadPromise;
}

function getFirebaseUid() {
    return (auth.currentUser && auth.currentUser.uid) || '';
}

async function deploySmartContract() {
    // Final client-side eligibility check; Firebase security rules/server validation must also enforce this.
    const applicantAgeRaw = document.getElementById('appAge').value.trim();
    const applicantAge = Number(applicantAgeRaw);
    const requiresGuardian = applicantAgeRaw !== '' && Number.isInteger(applicantAge) && applicantAge >= 16 && applicantAge < 18;
    if (applicantAgeRaw === '' || !Number.isInteger(applicantAge) || applicantAge < 16 || applicantAge > 99) {
        Util.toast('Please provide a valid applicant age (16–99).', 'error');
        proceedToStep(1);
        return;
    }
    if (requiresGuardian && (
        document.getElementById('appGuardianName').value.trim().length < 3 ||
        !Util.validateEmail(document.getElementById('appGuardianEmail').value.trim()) ||
        !Util.validatePhone(document.getElementById('appGuardianPhone').value.trim())
    )) {
        Util.toast('Guardian details must be completed for an applicant aged 16–17.', 'error');
        proceedToStep(1);
        handleAgeChange();
        return;
    }
    if (consumerBookingEnabled && applicantAge < 18) {
        Util.toast('Admin-assisted booking requires an adult applicant.', 'error');
        proceedToStep(1);
        return;
    }
    const amountInput = document.getElementById('appAmount');
    const amount = Number.parseFloat(amountInput ? amountInput.value : 0);

    if (!activeUser) {
        Util.toast('Session expired. Please sign in again.', 'error');
        return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
        Util.toast('Please enter a valid capital amount.', 'error');
        return;
    }

    try {
        await waitForInterestRates();
    } catch (e) {
        console.error('Interest rate load failed:', e);
        Util.toast('Could not load interest rates from Firebase. Try again.', 'error');
        return;
    }

    if (!appSelectedTenure || !Number.isFinite(Number(interestMatrix[appSelectedTenure]))) {
        Util.toast('Please select a valid tenure matrix.', 'error');
        return;
    }

    /* Force a fresh server read of BOTH financial settings before creating a loan. */
    try {
        const [feeSnap, rateSnap] = await Promise.all([
            db.ref('adminSettings/processingFee').once('value'),
            db.ref('adminSettings/interestMatrix').once('value')
        ]);
        applyFeeSnapshot(feeSnap);
        applyInterestSnapshot(rateSnap);
        if (!processingFeeLoaded || !interestRatesLoaded || interestMatrix[appSelectedTenure] === undefined) {
            throw new Error('Live fee or interest rate is unavailable.');
        }
        appSelectedInterest = Number(interestMatrix[appSelectedTenure]);
    } catch (err) {
        Util.toast('Could not verify current fee and rate: ' + (err.message || err), 'error');
        return;
    }

    const limit = consumerBookingEnabled ? getBookingCustomerLimit() : getCreditLimit();
    if (amount > limit) {
        Util.toast('Limit exceeded — maximum ' + Util.formatINR(limit) + '.', 'error');
        return;
    }

    const uid = getFirebaseUid();
    if (!uid) {
        Util.toast('Secure Firebase session not found. Continue with Google and try again.', 'error');
        return;
    }

    let checkedBooking = null;
    if (consumerBookingEnabled) {
        try { checkedBooking = await validateBookingConsentForSubmission(); }
        catch (err) { Util.toast(err.message || 'Could not verify customer authorization.', 'error'); return; }
    }

    const calcs = calcEMI();
    if (!processingFeeLoaded || !calcs.emi || !Number.isFinite(calcs.interest)) {
        Util.toast('Unable to calculate the contract. Check amount, tenure and interest rate.', 'error');
        return;
    }

    const btn = document.getElementById('btnSignContract');
    if (btn) {
        btn.disabled = true;
        btn.dataset.writing = 'true';
        btn.innerHTML = '<span class="material-symbols-rounded">hourglass_top</span> Saving application…';
    }
    Util.showLoad('Writing contract to ledger');

    const loanId = 'LN' + Date.now();
    const age = Number.parseInt(document.getElementById('appAge').value, 10);
    const isMinor = Number.isFinite(age) && age < 18;
    const nextDate = new Date();
    nextDate.setMonth(nextDate.getMonth() + 1);
    nextDate.setDate(2);

    const payload = {
        loanId,
        uid: checkedBooking ? checkedBooking.customerUid : uid,
        accNo: checkedBooking ? checkedBooking.accNo : activeUser.accNo,
        name: document.getElementById('appFullName').value.trim(),
        age,
        isMinor,
        phone: document.getElementById('appPhone').value.trim(),
        email: document.getElementById('appEmail').value.trim(),
        address: document.getElementById('appAddress').value.trim(),
        guardianName: isMinor ? document.getElementById('appGuardianName').value.trim() : '',
        guardianEmail: isMinor ? document.getElementById('appGuardianEmail').value.trim() : '',
        guardianPhone: isMinor ? document.getElementById('appGuardianPhone').value.trim() : '',
        type: appLoanType,
        amount,
        tenure: appSelectedTenure,
        interestRate: appSelectedInterest,
        emi: calcs.emi,
        interestTotal: calcs.interest,
        subtotal: calcs.subtotal,
        processingFee: calcs.processingFee,
        feeMode: appFeeMode,
        feePerEMI: calcs.feePerEMI,
        upfrontFee: calcs.upfrontFee,
        repaymentTotal: calcs.repaymentTotal,
        totalPayable: calcs.gross,
        status: 'Pending',
        isActive: false,
        completedEMIs: 0,
        remainingEMIs: appSelectedTenure,
        latePayments: 0,
        appliedDate: new Date().toISOString(),
        nextEmiDate: nextDate.toISOString(),
        creditScoreSnapshot: userCreditScore,
        calculationVersion: 2,
        ...(checkedBooking ? {
            bookedByAdmin: true,
            bookedByAdminUid: uid,
            bookingRequestId: consumerBookingRequestId,
            customerAuthorizedAt: checkedBooking.confirmedAt,
            bookingMethod: 'firebase-authenticated-inapp-code-consent'
        } : {})
    };

    try {
        const loanRef = db.ref('loans/' + loanId);
        const customerAccount = String(payload.accNo);
        const note = createPlaycodeXNotification(customerAccount, 'Loan application submitted',
            'Your loan application has been submitted for approval. ' + loanTermsNotification(payload) +
            '. Status: Pending. We will notify you after review.');
        const updates = {['loans/' + loanId]: payload, [note.path]: note.value};
        if (checkedBooking) {
            const requestPath = 'loanBookingRequests/' + checkedBooking.accNo + '/' + consumerBookingRequestId;
            updates[requestPath + '/status'] = 'completed';
            updates[requestPath + '/loanId'] = loanId;
            updates[requestPath + '/completedAt'] = firebase.database.ServerValue.TIMESTAMP;
        }
        await db.ref().update(updates);

        /* Read-after-write verification: prevents a false success if the write did not persist. */
        const verifySnap = await loanRef.once('value');
        if (!verifySnap.exists()) {
            throw new Error('Firebase write returned successfully but the contract could not be verified.');
        }

        const saved = verifySnap.val() || {};
        if (Number(saved.interestTotal) !== Number(payload.interestTotal) ||
            Number(saved.interestRate) !== Number(payload.interestRate) ||
            Number(saved.processingFee) !== Number(payload.processingFee) ||
            Number(saved.tenure) !== Number(payload.tenure)) {
            throw new Error('Saved contract failed financial-field verification.');
        }

        Util.hideLoad();
        openModal('modal-success');
    } catch (err) {
        console.error('LOAN SAVE ERROR:', err);
        Util.hideLoad();
        const detail = err && (err.message || err.code) ? (err.message || err.code) : 'Unknown Firebase error';
        Util.toast('Contract was not saved: ' + detail, 'error');
    } finally {
        if (btn) {
            delete btn.dataset.writing;
            btn.disabled = !processingFeeLoaded || !interestRatesLoaded;
            btn.innerHTML = '<span class="material-symbols-rounded">send</span> Submit Application';
        }
    }
}

function closeSuccessAndGoDashboard() {
    closeModal('modal-success');
    navigate('dashboard');
}


/* ============================================================================
   v4.5 — ADMIN-ASSISTED BOOKING. Code is delivered to customer's PlaycodeX
   notifications, and entered by the signed-in customer. Client-side OTP checks
   are not sufficient for financial-grade authentication. Enforce Firebase rules
   and server-side challenge throttling before a real money deployment.
   ============================================================================ */
function createPlaycodeXNotification(accountNo, title, message, iconType = 'service') {
    if (!/^\d{10}$/.test(String(accountNo || ''))) throw new Error('Invalid notification account number.');
    const id = 'NTF' + Date.now() + Math.floor(Math.random() * 100000).toString().padStart(5, '0');
    return {
        path: 'userNotifications/' + accountNo + '/' + id,
        value: {
            audience: 'all', createdAt: new Date().toISOString(), iconType,
            id, message, read: false, senderLabel: 'PlaycodeX Finance',
            targetAccNo: String(accountNo), title
        }
    };
}
function fourDigitBookingCode() {
    if (!window.crypto || !window.crypto.getRandomValues) throw new Error('Secure random number generator is unavailable.');
    const values = new Uint32Array(1);
    window.crypto.getRandomValues(values);
    return String(values[0] % 10000).padStart(4, '0');
}
function bookingNonce() {
    const values = new Uint8Array(16);
    window.crypto.getRandomValues(values);
    return Array.from(values, v => v.toString(16).padStart(2, '0')).join('');
}
async function bookingCodeDigest(accountNo, requestId, nonce, code) {
    if (!window.crypto || !window.crypto.subtle) throw new Error('This feature requires HTTPS for code verification.');
    const payload = new TextEncoder().encode([accountNo, requestId, nonce, code].join(':'));
    const hash = await crypto.subtle.digest('SHA-256', payload);
    return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
}
function loanTermsNotification(loan) {
    const rate = Number(loan.interestRate || 0).toFixed(2);
    const fee = Number(loan.processingFee || 0);
    return 'Loan ' + (loan.loanId || '') + ' | ' + (loan.type || 'Personal') +
        ' | Amount ' + Util.formatINR(loan.amount) +
        ' | Estimated EMI ' + Util.formatINR(loan.emi) + '/month' +
        ' | Tenure ' + loan.tenure + ' months' +
        ' | Interest ' + rate + '%' +
        ' | Processing fee ' + Util.formatINR(fee);
}
function isAdminBookingSession() {
    return !!(activeUser && auth.currentUser && activeUser.googleUid === auth.currentUser.uid && String(activeUser.role || '').toLowerCase() === 'admin');
}
function normalizedBookingEmail(email) { return String(email || '').trim().toLowerCase(); }
function bookingAccountIsValid(no) { return /^\d{10}$/.test(String(no || '')); }
function getBookingCustomerLimit() {
    const score = Number(consumerBookingTarget && consumerBookingTarget.creditScore);
    if (!Number.isFinite(score) || score < 100) return 1000;
    return score >= 600 ? 20000 : score >= 500 ? 5000 : score >= 400 ? 2500 : 1000;
}
function clearConsumerBookingVerification() {
    if (consumerBookingConsentRef) { try { consumerBookingConsentRef.off(); } catch (e) {} }
    if (consumerBookingRequestRef) { try { consumerBookingRequestRef.off(); } catch (e) {} }
    consumerBookingConsentRef = null;
    consumerBookingRequestRef = null;
    consumerBookingCodeSentAt = 0;
    consumerBookingMode = '';
    consumerBookingRequestId = '';
    consumerBookingCurrentRequestDigest = '';
    consumerBookingApproved = false;
    updateBookingContinueButton();
}
function updateBookingContinueButton() {
    const btn = document.getElementById('bookingContinueButton');
    if (!btn) return;
    const eligible = !consumerBookingEnabled || (isAdminBookingSession() && consumerBookingTarget && consumerBookingApproved);
    btn.disabled = !eligible;
    btn.classList.toggle('booking-ready', !!(consumerBookingEnabled && eligible));
    btn.setAttribute('aria-disabled', String(!eligible));
    btn.innerHTML = eligible ? 'Continue to Security <span class="material-symbols-rounded">arrow_forward</span>' :
        '<span class="material-symbols-rounded">lock</span> Awaiting customer verification';
}
function toggleConsumerBooking(enabled) {
    if (enabled && !isAdminBookingSession()) {
        Util.toast('An authorized administrator session is required.', 'error');
        const box = document.getElementById('consumerBookingToggle');
        if (box) box.checked = false;
        return;
    }
    consumerBookingEnabled = !!enabled;
    consumerBookingLookupRevision++;
    clearConsumerBookingVerification();
    consumerBookingTarget = null;
    document.getElementById('consumerBookingContent').hidden = !enabled;
    document.getElementById('bookingFetchedProfile').hidden = true;
    document.getElementById('bookingVerifyActions').hidden = true;
    document.getElementById('bookingAccountNumber').value = '';
    document.getElementById('appFullName').readOnly = false;
    document.getElementById('appEmail').readOnly = false;
    document.getElementById('appFullName').value = enabled ? '' : (activeUser.fullName || '');
    document.getElementById('appEmail').value = enabled ? '' : (activeUser.email || '');
    document.getElementById('appMaxLimit').textContent = getCreditLimit().toLocaleString('en-IN');
    updateBookingContinueButton();
}
function resetConsumerBookingLookup() {
    consumerBookingLookupRevision++;
    clearConsumerBookingVerification();
    consumerBookingTarget = null;
    document.getElementById('bookingFetchedProfile').hidden = true;
    document.getElementById('bookingVerifyActions').hidden = true;
    document.getElementById('appFullName').readOnly = false;
    document.getElementById('appEmail').readOnly = false;
    document.getElementById('appFullName').value = '';
    document.getElementById('appEmail').value = '';
    document.getElementById('appMaxLimit').textContent = getCreditLimit().toLocaleString('en-IN');
    updateBookingContinueButton();
}
async function fetchConsumerForBooking() {
    if (!consumerBookingEnabled || !isAdminBookingSession()) return Util.toast('Admin authorization is required.', 'error');
    const no = document.getElementById('bookingAccountNumber').value.trim();
    if (!bookingAccountIsValid(no)) return Util.toast('Enter a valid 10-digit PlaycodeX account number.', 'error');
    const revision = ++consumerBookingLookupRevision;
    clearConsumerBookingVerification();
    consumerBookingTarget = null;
    try {
        const snap = await db.ref('users/' + no).once('value');
        if (revision !== consumerBookingLookupRevision) return;
        if (!snap.exists()) throw new Error('No customer was found with this account number.');
        const customer = snap.val() || {};
        if (String(customer.accNo || no) !== no) throw new Error('Account record does not match the account number.');
        if (String(customer.role || 'user').toLowerCase() === 'admin') throw new Error('Select a customer account, not an administrator account.');
        const email = normalizedBookingEmail(customer.googleEmail || customer.email);
        if (!customer.googleUid || !customer.fullName || !Util.validateEmail(email)) {
            throw new Error('This account must have a valid name and a linked Firebase/Google login email.');
        }
        consumerBookingTarget = { accNo: no, fullName: String(customer.fullName), email, googleUid: String(customer.googleUid), creditScore: Number(customer.creditScore) };
        document.getElementById('appFullName').value = customer.fullName;
        document.getElementById('appEmail').value = email;
        document.getElementById('appFullName').readOnly = true;
        document.getElementById('appEmail').readOnly = true;
        const card = document.getElementById('bookingFetchedProfile');
        card.replaceChildren();
        const nameEl = document.createElement('strong'); nameEl.textContent = customer.fullName;
        const emailEl = document.createElement('span'); emailEl.textContent = email;
        const accEl = document.createElement('span'); accEl.textContent = 'Account: ' + no;
        card.append(nameEl, emailEl, accEl); card.hidden = false;
        document.getElementById('bookingVerifyActions').hidden = false;
        document.getElementById('appMaxLimit').textContent = getBookingCustomerLimit().toLocaleString('en-IN');
        updateBookingVerificationState('Customer code confirmation required', '');
        // Resume an outstanding request for this administrator after navigating away or refreshing.
        try {
            const [requestsSnap, consentsSnap] = await Promise.all([
                db.ref('loanBookingRequests/' + no).once('value'),
                db.ref('loanBookingConsents/' + no).once('value')
            ]);
            if (revision !== consumerBookingLookupRevision) return;
            const reqs = requestsSnap.val() || {};
            const consents = consentsSnap.val() || {};
            const pending = Object.entries(reqs).filter(([requestId, req]) =>
                req && req.status === 'pending' && req.adminUid === getFirebaseUid() &&
                req.customerUid === consumerBookingTarget.googleUid &&
                req.customerEmail === email && Number(req.expiresAt) > Date.now() &&
                !(consents[requestId] && consents[requestId].confirmed === false)
            ).sort((a,b) => Number(b[1].createdAt || 0) - Number(a[1].createdAt || 0));
            if (pending.length) {
                consumerBookingRequestId = pending[0][0];
                consumerBookingCurrentRequestDigest = pending[0][1].codeDigest || '';
                consumerBookingCodeSentAt = Number(pending[0][1].codeSentAt || pending[0][1].createdAt) || 0;
                updateBookingVerificationState('Existing request found · Checking authorization', 'pending');
                listenForCustomerBookingConsent(no, consumerBookingRequestId);
            }
        } catch (resumeError) {
            console.warn('Could not restore a previous customer verification request:', resumeError);
        }
        updateBookingContinueButton();
        Util.toast(consumerBookingRequestId ? 'Customer account and existing verification request restored.' : 'Customer account found. Request their authorization to proceed.', 'info');
    } catch (e) { if (revision === consumerBookingLookupRevision) Util.toast(e.message || 'Unable to fetch customer account.', 'error'); }
}
function bookingCooldownSeconds(lastSentAt) {
    if (!Number.isFinite(Number(lastSentAt)) || !Number(lastSentAt)) return 0;
    return Math.max(0, Math.ceil((Number(lastSentAt) + BOOKING_RESEND_COOLDOWN_MS - Date.now()) / 1000));
}
function bookingCountdownText(seconds) {
    return '00:' + String(seconds).padStart(2, '0');
}
function refreshBookingResendControls() {
    const seconds = bookingCooldownSeconds(consumerBookingCodeSentAt);
    const adminButton = document.getElementById('bookingVerifyButton');
    const adminCountdown = document.getElementById('bookingAdminCountdown');
    const isPending = consumerBookingEnabled && consumerBookingRequestId && consumerBookingMode === 'pending';
    if (adminCountdown) {
        adminCountdown.hidden = !isPending || seconds === 0;
        adminCountdown.textContent = isPending && seconds ? 'Resend available in ' + bookingCountdownText(seconds) : '';
    }
    if (adminButton) {
        adminButton.disabled = consumerBookingMode === 'verified' || consumerBookingMode === 'declined' || bookingResendBusy || (isPending && seconds > 0);
        adminButton.textContent = consumerBookingMode === 'verified' ? 'Verified' :
            isPending ? (seconds ? 'Resend in ' + bookingCountdownText(seconds) : 'Resend code') : 'Send 4-digit code';
    }
    const popupButton = document.getElementById('bookingSendRequestButton');
    if (popupButton) {
        popupButton.disabled = consumerBookingMode === 'verified' || consumerBookingMode === 'declined' || bookingResendBusy || (isPending && seconds > 0);
        popupButton.textContent = isPending ? (seconds ? 'Resend in ' + bookingCountdownText(seconds) : 'Resend verification code') : 'Send code to PlaycodeX';
    }
    const customerButton = document.getElementById('customerBookingResendButton');
    const customerCountdown = document.getElementById('customerBookingCountdown');
    const request = customerBookingRequestCache[selectedCustomerBookingRequestId] || null;
    const customerSeconds = request ? bookingCooldownSeconds(request.codeSentAt || request.createdAt) : 0;
    const valid = request && request.status === 'pending' && Number(request.expiresAt) > Date.now() &&
        !customerBookingConsentCache[selectedCustomerBookingRequestId];
    const requestInfo = document.getElementById('customerBookingRequestInfo');
    if (requestInfo && request && selectedCustomerBookingRequestId) {
        requestInfo.textContent = 'Account ' + request.accNo + ' · ' + (request.type || 'Personal') +
            ' loan. Check your PlaycodeX notifications for the latest 4-digit code. Expires ' +
            new Date(request.expiresAt).toLocaleString('en-IN') + '.';
    }
    if (customerButton) {
        customerButton.disabled = !valid || customerBookingResendBusy || customerSeconds > 0;
        customerButton.textContent = customerBookingResendBusy ? 'Sending...' : customerSeconds > 0 ? 'Resend in ' + bookingCountdownText(customerSeconds) : 'Resend code';
    }
    if (customerCountdown) customerCountdown.textContent = !valid ? 'This request is no longer available.' :
        customerSeconds ? 'You can request another code in ' + bookingCountdownText(customerSeconds) : 'Did not receive the code? Resend is available.';
}
function updateBookingVerificationState(message, mode) {
    const status = document.getElementById('bookingVerificationState');
    consumerBookingMode = mode || '';
    if (status) {
        status.className = 'consumer-booking-state ' + consumerBookingMode;
        status.textContent = message;
    }
    refreshBookingResendControls();
}
function openBookingVerifyModal() {
    if (!isAdminBookingSession() || !consumerBookingEnabled || !consumerBookingTarget) return Util.toast('Fetch a valid customer first.', 'error');
    if (consumerBookingApproved) return Util.toast('Customer has already authorized this booking.', 'info');
    if (consumerBookingMode === 'declined') return Util.toast('This request was declined. Fetch the account again to start a new request.', 'warn');
    const seconds = bookingCooldownSeconds(consumerBookingCodeSentAt);
    if (consumerBookingRequestId && seconds > 0) return Util.toast('Resend available in ' + bookingCountdownText(seconds) + '.', 'info');
    const title = document.getElementById('bookingVerifyTitle');
    if (title) title.textContent = consumerBookingRequestId ? 'Resend PlaycodeX verification code' : 'Send PlaycodeX verification code';
    refreshBookingResendControls();
    openModal('modal-booking-verify');
}
// Updates one existing request instead of creating duplicates. Only the newest code works.
async function resendExistingBookingCode(accNo, requestId, expectedCustomerUid) {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in to request a new verification code.');
    const path = 'loanBookingRequests/' + accNo + '/' + requestId;
    const ref = db.ref(path);
    const snapshot = await ref.once('value');
    const request = snapshot.val();
    if (!request || request.status !== 'pending' || Number(request.expiresAt) <= Date.now()) {
        throw new Error('This request has expired. Ask the administrator to start a new request.');
    }
    if (request.customerUid !== expectedCustomerUid ||
        (request.customerUid !== user.uid && request.adminUid !== user.uid)) {
        throw new Error('This verification request does not belong to your account.');
    }
    const existingConsent = await db.ref('loanBookingConsents/' + accNo + '/' + requestId).once('value');
    if (existingConsent.exists()) throw new Error('This request has already been answered.');
    const seconds = bookingCooldownSeconds(request.codeSentAt || request.createdAt);
    if (seconds > 0) throw new Error('Please wait ' + bookingCountdownText(seconds) + ' before requesting another code.');
    // A resend must not accidentally repeat the same 4 digits (1 in 10,000 chance).
    let code = fourDigitBookingCode();
    for (let attempt = 0; attempt < 20; attempt++) {
        if (await bookingCodeDigest(accNo, requestId, request.codeNonce || '', code) !== request.codeDigest) break;
        code = fourDigitBookingCode();
    }
    if (await bookingCodeDigest(accNo, requestId, request.codeNonce || '', code) === request.codeDigest) {
        throw new Error('Could not generate a distinct code. Please try again.');
    }
    const nonce = bookingNonce();
    const digest = await bookingCodeDigest(accNo, requestId, nonce, code);
    const nowTime = Date.now();
    const result = await ref.transaction(current => {
        if (!current || current.status !== 'pending' || Number(current.expiresAt) <= nowTime ||
            current.customerUid !== expectedCustomerUid ||
            (current.customerUid !== user.uid && current.adminUid !== user.uid) ||
            bookingCooldownSeconds(current.codeSentAt || current.createdAt) > 0) return;
        return {...current, codeNonce: nonce, codeDigest: digest,
            codeSentAt: nowTime, expiresAt: nowTime + BOOKING_CODE_EXPIRY_MS};
    }, undefined, false);
    if (!result.committed) throw new Error('Code was already refreshed or request is no longer available.');
    const notification = createPlaycodeXNotification(accNo, 'New loan verification code',
        'Your NEW PlaycodeX Finance verification code is ' + code + '. This replaces any previous code for the ' +
        (request.type || 'Personal') + ' loan booking request. Valid for 10 minutes. Enter it yourself in Finance > My Loans. Never share this code.');
    await db.ref(notification.path).set(notification.value);
    if (consumerBookingRequestId === requestId && consumerBookingTarget && consumerBookingTarget.accNo === accNo) {
        consumerBookingCurrentRequestDigest = digest;
        consumerBookingCodeSentAt = nowTime;
    }
    refreshBookingResendControls();
    return result.snapshot.val();
}
async function sendCustomerBookingVerification() {
    if (!isAdminBookingSession() || !consumerBookingEnabled || !consumerBookingTarget) return Util.toast('Admin account and customer lookup are required.', 'error');
    if (bookingResendBusy) return;
    const {accNo, googleUid, email} = consumerBookingTarget;
    bookingResendBusy = true;
    refreshBookingResendControls();
    try {
        if (consumerBookingRequestId) {
            await resendExistingBookingCode(accNo, consumerBookingRequestId, googleUid);
            closeModal('modal-booking-verify');
            updateBookingVerificationState('New code sent · Awaiting customer confirmation', 'pending');
            Util.toast('New code sent to customer notifications; old code is invalid.', 'success');
            return;
        }
        const fresh = await db.ref('users/' + accNo).once('value');
        const row = fresh.val() || {};
        if (!fresh.exists() || String(row.googleUid) !== googleUid || normalizedBookingEmail(row.googleEmail || row.email) !== email) {
            throw new Error('Customer account details changed. Fetch the account again.');
        }
        const id = db.ref('loanBookingRequests/' + accNo).push().key;
        if (!id) throw new Error('Could not allocate a request ID.');
        const code = fourDigitBookingCode();
        const nonce = bookingNonce();
        const digest = await bookingCodeDigest(accNo, id, nonce, code);
        const notification = createPlaycodeXNotification(accNo,
            'Loan booking verification code',
            'Your PlaycodeX Finance verification code is ' + code + '. An admin requested to prepare a ' +
            (appLoanType || 'Personal') + ' loan application for your account. Code expires in 10 minutes. ' +
            'Open Finance > My Loans to review and enter the code. Do not share your code.');
        const requestPayload = {
            accNo, customerUid: googleUid, customerEmail: email, customerName: row.fullName,
            adminUid: auth.currentUser.uid, adminAccNo: String(activeUser.accNo),
            type: appLoanType, status: 'pending',
            codeNonce: nonce, codeDigest: digest, verificationMethod: 'playcodex-in-app-4digit',
            createdAt: firebase.database.ServerValue.TIMESTAMP,
            codeSentAt: Date.now(),
            expiresAt: Date.now() + BOOKING_CODE_EXPIRY_MS
        };
        await db.ref().update({
            ['loanBookingRequests/' + accNo + '/' + id]: requestPayload,
            [notification.path]: notification.value
        });
        consumerBookingRequestId = id;
        consumerBookingCurrentRequestDigest = digest;
        consumerBookingCodeSentAt = requestPayload.codeSentAt;
        listenForCustomerBookingConsent(accNo, id);
        closeModal('modal-booking-verify');
        updateBookingVerificationState('Waiting for customer code confirmation', 'pending');
        Util.toast('4-digit code sent to customer PlaycodeX notifications.', 'success');
    } catch (e) {
        Util.toast('Could not request verification: ' + (e.message || e), 'error');
    } finally {
        bookingResendBusy = false;
        refreshBookingResendControls();
    }
}
function listenForCustomerBookingConsent(accNo, requestId) {
    if (consumerBookingConsentRef) { try { consumerBookingConsentRef.off(); } catch (_) {} }
    if (consumerBookingRequestRef) { try { consumerBookingRequestRef.off(); } catch (_) {} }
    consumerBookingApproved = false;
    consumerBookingRequestRef = db.ref('loanBookingRequests/' + accNo + '/' + requestId);
    consumerBookingRequestRef.on('value', snap => {
        if (!consumerBookingEnabled || consumerBookingRequestId !== requestId || !consumerBookingTarget || consumerBookingTarget.accNo !== accNo) return;
        const request = snap.val() || {};
        consumerBookingCodeSentAt = Number(request.codeSentAt || request.createdAt) || 0;
        consumerBookingCurrentRequestDigest = request.codeDigest || '';
        refreshBookingResendControls();
    }, err => console.warn('Could not refresh booking code status:', err));
    consumerBookingConsentRef = db.ref('loanBookingConsents/' + accNo + '/' + requestId);
    consumerBookingConsentRef.on('value', snap => {
        if (!consumerBookingEnabled || consumerBookingRequestId !== requestId || !consumerBookingTarget || consumerBookingTarget.accNo !== accNo) return;
        const data = snap.val() || {};
        const verified = data.confirmed === true && data.codeVerified === true &&
            String(data.customerUid || '') === consumerBookingTarget.googleUid &&
            data.codeDigestVerified === consumerBookingCurrentRequestDigest;
        consumerBookingApproved = verified;
        updateBookingVerificationState(verified ? 'Verified · Customer has authorized this request' : data.confirmed === false ? 'Customer declined this request' : 'Waiting for customer authorization', verified ? 'verified' : data.confirmed === false ? 'declined' : 'pending');
        updateBookingContinueButton();
    }, err => Util.toast('Could not monitor customer verification: ' + (err.message || err), 'error'));
}
function attachCustomerBookingRequestsListener(accNo) {
    if (customerBookingRequestsRef) { try { customerBookingRequestsRef.off(); } catch (_) {} }
    if (customerBookingConsentsRef) { try { customerBookingConsentsRef.off(); } catch (_) {} }
    customerBookingRequestsRef = null;
    customerBookingConsentsRef = null;
    customerBookingRequestCache = {};
    customerBookingConsentCache = {};
    if (!accNo || !auth.currentUser || (activeUser && String(activeUser.role || '').toLowerCase() === 'admin')) { renderCustomerBookingRequests(); return; }
    customerBookingConsentsRef = db.ref('loanBookingConsents/' + accNo);
    customerBookingConsentsRef.on('value', snap => {
        customerBookingConsentCache = snap.val() || {};
        renderCustomerBookingRequests();
    }, err => console.warn('Customer consent status unavailable:', err));
    customerBookingRequestsRef = db.ref('loanBookingRequests/' + accNo);
    customerBookingRequestsRef.on('value', snap => {
        customerBookingRequestCache = snap.val() || {};
        renderCustomerBookingRequests();
        refreshBookingResendControls();
    }, err => console.warn('Customer verification requests are unavailable:', err));
}
function renderCustomerBookingRequests() {
    const host = document.getElementById('bookingCustomerRequestList');
    if (!host) return;
    const uid = getFirebaseUid();
    const entries = Object.entries(customerBookingRequestCache).filter(([id, req]) =>
        req && req.status === 'pending' && !customerBookingConsentCache[id] && String(req.customerUid) === uid && Number(req.expiresAt) > Date.now()
    ).sort((a,b) => Number(b[1].createdAt || 0) - Number(a[1].createdAt || 0));
    host.hidden = entries.length === 0;
    host.replaceChildren();
    if (!entries.length) return;
    const title = document.createElement('h3'); title.textContent = 'Admin-assisted loan verification';
    const subtitle = document.createElement('p'); subtitle.textContent = 'Review and authorize only the loan booking requests that you recognize.';
    host.append(title, subtitle);
    for (const [id, req] of entries) {
        const item = document.createElement('div'); item.className = 'booking-request-item';
        const information = document.createElement('div');
        const label = document.createElement('strong'); label.textContent = (req.type || 'Personal') + ' loan · Verification requested';
        const created = document.createElement('span'); created.textContent = 'Request for account ' + String(req.accNo || activeUser.accNo);
        information.append(label, created);
        const button = document.createElement('button'); button.className='btn btn-primary btn-sm'; button.textContent='Review request';
        button.addEventListener('click', () => openCustomerBookingModal(id));
        item.append(information, button); host.append(item);
    }
}
function openCustomerBookingModal(id) {
    const req = customerBookingRequestCache[id];
    if (!req || req.status !== 'pending' || String(req.customerUid) !== getFirebaseUid() || !activeUser || String(req.accNo) !== String(activeUser.accNo)) {
        return Util.toast('This request is not assigned to your account.', 'error');
    }
    selectedCustomerBookingRequestId = id;
    const info = document.getElementById('customerBookingRequestInfo');
    if (info) info.textContent = 'Account ' + req.accNo + ' · ' + (req.type || 'Personal') + ' loan. Check your PlaycodeX notifications for the 4-digit code. Expires ' + new Date(req.expiresAt).toLocaleString('en-IN') + '.';
    const codeEl = document.getElementById('customerBookingCode');
    if (codeEl) codeEl.value = '';
    const codeGroup = document.getElementById('customerBookingCodeGroup');
    if (codeGroup) codeGroup.hidden = false;
    refreshBookingResendControls();
    openModal('modal-customer-booking');
}
async function resendCustomerBookingCode() {
    const id = selectedCustomerBookingRequestId;
    const user = auth.currentUser;
    if (customerBookingResendBusy) return;
    if (!id || !user || !activeUser || String(activeUser.googleUid) !== user.uid) {
        return Util.toast('Sign in as the account holder to resend a code.', 'error');
    }
    const accNo = String(activeUser.accNo || '');
    const request = customerBookingRequestCache[id];
    if (!request || request.customerUid !== user.uid || request.accNo !== accNo) {
        return Util.toast('This verification request does not belong to your account.', 'error');
    }
    customerBookingResendBusy = true;
    refreshBookingResendControls();
    try {
        await resendExistingBookingCode(accNo, id, user.uid);
        const input = document.getElementById('customerBookingCode');
        if (input) input.value = '';
        delete bookingLocalAttempts[id];
        Util.toast('New 4-digit code sent to your PlaycodeX notifications. The previous code no longer works.', 'success');
    } catch (error) {
        Util.toast(error.message || 'Could not resend the verification code.', 'error');
    } finally {
        customerBookingResendBusy = false;
        refreshBookingResendControls();
    }
}
// Date-based countdowns continue correctly after navigating away and back.
setInterval(refreshBookingResendControls, 1000);
async function customerRespondToBooking(confirmed) {
    const id = selectedCustomerBookingRequestId;
    const user = auth.currentUser;
    if (!id || !activeUser || !user || String(activeUser.googleUid) !== String(user.uid)) return Util.toast('Sign in with your linked customer account.', 'error');
    const accNo = String(activeUser.accNo);
    const btn = document.getElementById('customerBookingConfirmButton');
    if (btn) btn.disabled = true;
    try {
        const requestSnap = await db.ref('loanBookingRequests/' + accNo + '/' + id).once('value');
        const req = requestSnap.val() || {};
        if (!requestSnap.exists() || req.status !== 'pending' || req.customerUid !== user.uid || Number(req.expiresAt) <= Date.now()) throw new Error('This request has expired or is no longer available.');
        if (normalizedBookingEmail(req.customerEmail) !== normalizedBookingEmail(user.email) ||
            normalizedBookingEmail(req.customerEmail) !== normalizedBookingEmail(activeUser.googleEmail || activeUser.email)) {
            throw new Error('The linked Firebase email does not match this account.');
        }
        let codeValid = false;
        if (confirmed) {
            const code = (document.getElementById('customerBookingCode')?.value || '').trim();
            if (!/^\d{4}$/.test(code)) throw new Error('Enter the 4-digit code from your PlaycodeX notifications.');
            if ((bookingLocalAttempts[id] || 0) >= 5) throw new Error('Too many attempts in this session. Request a fresh code.');
            const digest = await bookingCodeDigest(accNo, id, req.codeNonce || '', code);
            if (digest !== req.codeDigest) {
                bookingLocalAttempts[id] = (bookingLocalAttempts[id] || 0) + 1;
                throw new Error('Incorrect code. Check your PlaycodeX notifications.');
            }
            codeValid = true;
        }
        const result = {
            customerUid: user.uid,
            confirmed: !!confirmed,
            codeVerified: codeValid,
            codeDigestVerified: codeValid ? req.codeDigest : '',
            confirmedAt: firebase.database.ServerValue.TIMESTAMP
        };
        const ref = db.ref('loanBookingConsents/' + accNo + '/' + id);
        const exists = await ref.once('value');
        if (exists.exists()) throw new Error('You have already responded to this request.');
        const updates = {['loanBookingConsents/' + accNo + '/' + id]: result};
        if (/^\d{10}$/.test(String(req.adminAccNo || ''))) {
            const note = createPlaycodeXNotification(req.adminAccNo,
                confirmed ? 'Customer authorized loan booking' : 'Customer declined loan booking',
                'Customer account ' + accNo + ' has ' + (confirmed ? 'confirmed the in-app booking request.' : 'declined the booking request.') + ' Request ' + id + '.');
            updates[note.path] = note.value;
        }
        await db.ref().update(updates);
        closeModal('modal-customer-booking');
        selectedCustomerBookingRequestId = '';
        Util.toast(confirmed ? 'Your booking consent was recorded. The administrator can now prepare the application.' : 'Request declined. No loan application was authorized.', confirmed ? 'success' : 'info');
        // Do not erase the admin request, historical records, or interest settings.
        customerBookingConsentCache[id] = result;
        renderCustomerBookingRequests();
    } catch (e) { Util.toast(e.message || 'Could not record your response.', 'error'); }
    finally { if (btn) btn.disabled = false; }
}
async function validateBookingConsentForSubmission() {
    if (!isAdminBookingSession() || !consumerBookingEnabled || !consumerBookingTarget || !consumerBookingRequestId || !consumerBookingApproved) {
        throw new Error('Customer identity and authorization must be verified before submission.');
    }
    const {accNo, googleUid, email} = consumerBookingTarget;
    if (!bookingAccountIsValid(accNo) || document.getElementById('bookingAccountNumber').value.trim() !== accNo) throw new Error('The customer account number changed.');
    const [recordSnap, requestSnap, consentSnap] = await Promise.all([
        db.ref('users/' + accNo).once('value'),
        db.ref('loanBookingRequests/' + accNo + '/' + consumerBookingRequestId).once('value'),
        db.ref('loanBookingConsents/' + accNo + '/' + consumerBookingRequestId).once('value')
    ]);
    const record = recordSnap.val() || {}, request = requestSnap.val() || {}, consent = consentSnap.val() || {};
    if (!recordSnap.exists() || String(record.googleUid) !== googleUid || normalizedBookingEmail(record.googleEmail || record.email) !== email) throw new Error('Customer account no longer matches. Fetch it again.');
    if (!requestSnap.exists() || request.status !== 'pending' || request.adminUid !== getFirebaseUid() || request.customerUid !== googleUid || Number(request.expiresAt) <= Date.now()) throw new Error('Booking authorization request is invalid or expired.');
    if (consent.confirmed !== true || consent.codeVerified !== true || consent.codeDigestVerified !== request.codeDigest || consent.customerUid !== googleUid || !Number.isFinite(Number(consent.confirmedAt))) throw new Error('Customer has not completed code confirmation.');
    if (document.getElementById('appFullName').value.trim() !== String(record.fullName || '') || normalizedBookingEmail(document.getElementById('appEmail').value) !== email) throw new Error('Applicant identity differs from the verified account.');
    return {accNo, customerUid:googleUid, confirmedAt:consent.confirmedAt};
}

/* ==========================================================================
   MY LOANS — filter + full-scan rendering
   ========================================================================== */
function setMyLoansFilter(status, el) {
    myLoansCurrentFilter = status;
    document.querySelectorAll('#myLoansFilterBar .filter-chip').forEach(c => c.classList.remove('active'));
    if (el) el.classList.add('active');
    renderMyLoansTable(cachedUserLoans, myLoansCurrentFilter);
}

function updateMyLoansFilterCounts(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const counts = { all: list.length, pending: 0, approved: 0, rejected: 0, completed: 0, settled: 0 };
    list.forEach(l => {
        const s = String(l.status || '').toLowerCase();
        if (counts[s] !== undefined) counts[s]++;
    });
    Object.keys(counts).forEach(k => {
        const el = document.getElementById('cnt-' + k);
        if (el) el.innerText = counts[k];
    });
}

function renderMyLoansTable(rows, filter) {
    const tbody = document.getElementById('myLoansTableBody');
    const countEl = document.getElementById('myLedgerCount');
    if (!tbody) return;

    const list = Array.isArray(rows) ? rows : [];
    const filtered = (filter && filter !== 'all')
        ? list.filter(l => String(l.status || '').toLowerCase() === filter.toLowerCase())
        : list;

    tbody.innerHTML = '';

    if (!filtered.length) {
        const isFiltered = filter && filter !== 'all';
        tbody.innerHTML = `
            <tr><td colspan="8">
                <div class="empty-state">
                    <span class="material-symbols-rounded">${isFiltered ? 'filter_alt_off' : 'description'}</span>
                    <h4>${isFiltered ? 'No ' + Util.escape(filter) + ' contracts' : 'No contracts found'}</h4>
                    <p>${isFiltered ? 'Try a different filter.' : 'Initiate a capital allocation to create your first contract.'}</p>
                </div>
            </td></tr>`;
        if (countEl) countEl.innerText = '0 Contracts';
        return;
    }

    filtered.forEach(l => {
        const d = new Date(l.nextEmiDate);
        const dueStr = (l.status === 'Completed' || l.status === 'Settled' || l.status === 'Rejected')
            ? '—' : (isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN'));
        const progress = (l.tenure - l.remainingEMIs) + '/' + l.tenure;
        tbody.innerHTML += `
            <tr>
                <td data-label="Contract ID"><span class="cell-id">${Util.escape(l.loanId)}</span></td>
                <td data-label="Capital">${Util.formatINR(l.amount)}</td>
                <td data-label="Term">${Util.escape(l.tenure)}M</td>
                <td data-label="Rate">${Number(l.interestRate || 0).toFixed(2)}%</td>
                <td data-label="Cycle (EMI)">${Util.formatINR(l.emi)}</td>
                <td data-label="Progress">${progress}</td>
                <td data-label="Status"><span class="chip chip-${String(l.status || '').toLowerCase()}">${Util.escape(l.status)}</span></td>
                <td data-label="Next Due">${dueStr}</td>
            </tr>`;
    });
    if (countEl) countEl.innerText = filtered.length + (filtered.length === 1 ? ' Contract' : ' Contracts');
}

function fetchMyLedger() {
    if (!activeUser) return;
    if (!userLoansListenerRef) attachUserLoansListener(activeUser.accNo);
    updateMyLoansFilterCounts(cachedUserLoans);
    renderMyLoansTable(cachedUserLoans, myLoansCurrentFilter);
}

/* ==========================================================================
   ADMIN LEDGER
   ========================================================================== */
function fetchAdminLedger() {
    if (!activeUser || String(activeUser.role || '').toLowerCase() !== 'admin' || !auth.currentUser) return;
    if (adminLedgerListenerRef) return;
    adminLedgerListenerRef = db.ref('loans');
    adminLedgerListenerRef.on('value', snap => {
        adminLedgerCache = {};
        let total = 0, pending = 0, active = 0, disbursed = 0;
        let outstandingTotal = 0, feeRevenue = 0, lateTotal = 0, minorTotal = 0;
        const stateCount = {};

        if (snap.exists()) {
            snap.forEach(child => {
                const l = child.val() || {};
                adminLedgerCache[child.key] = l;
                total++;
                if (l.status === 'Pending') pending++;
                if (l.isActive) {
                    active++;
                    outstandingTotal += (Number(l.emi) || 0) * (Number(l.remainingEMIs) || 0);
                }
                if (l.status !== 'Pending' && l.status !== 'Rejected') {
                    disbursed += Number(l.amount) || 0;
                    feeRevenue += Number(l.processingFee) || 0;
                }
                if (l.latePayments) lateTotal += Number(l.latePayments) || 0;
                if (l.isMinor) minorTotal++;
                const st = l.status || 'Unknown';
                stateCount[st] = (stateCount[st] || 0) + 1;
            });
        }

        Util.animateCount('adTotalLoans', total);
        Util.animateCount('adPendingLoans', pending);
        Util.animateCount('adActiveLoans', active);
        document.getElementById('adTotalDisbursed').innerText = Util.formatINR(disbursed);

        const avgTicket = total ? (disbursed / Math.max(1, total - pending)) : 0;
        document.getElementById('anAvgTicket').innerText = Util.formatINR(Math.round(avgTicket) || 0);
        document.getElementById('anOutstanding').innerText = Util.formatINR(Math.round(outstandingTotal));
        document.getElementById('anFees').innerText = Util.formatINR(Math.round(feeRevenue));
        Util.animateCount('anLate', lateTotal);
        Util.animateCount('anMinor', minorTotal);

        const approved = Object.keys(adminLedgerCache).filter(k => ['Approved','Completed','Settled'].includes(adminLedgerCache[k].status)).length;
        const ratio = total ? Math.round((approved / total) * 100) : 0;
        document.getElementById('anRatio').innerText = ratio + '%';

        const breakdown = document.getElementById('anStateBreakdown');
        if (breakdown) {
            const keys = Object.keys(stateCount);
            if (!keys.length) {
                breakdown.innerHTML = '<div class="empty-state"><span class="material-symbols-rounded">analytics</span><h4>No data available</h4></div>';
            } else {
                breakdown.innerHTML = keys.map(k => {
                    const pct = Math.round((stateCount[k] / total) * 100);
                    return `
                        <div style="margin-bottom:16px;">
                            <div class="flex-between mb-1">
                                <span class="fs-13 fw-700">${Util.escape(k)}</span>
                                <span class="fs-13 text-muted">${stateCount[k]} · ${pct}%</span>
                            </div>
                            <div class="mini-progress"><div class="mini-progress-bar" style="width:${pct}%"></div></div>
                        </div>`;
                }).join('');
            }
        }
        renderAdminLedger();
    });
}
function renderAdminLedger() {
    const tbody = document.getElementById('adminLedgerBody');
    if (!tbody) return;
    const searchEl = document.getElementById('adminSearch');
    const filterEl = document.getElementById('adminFilter');
    const search = searchEl ? searchEl.value.trim().toLowerCase() : '';
    const filter = filterEl ? filterEl.value : 'all';
    const rows = Object.keys(adminLedgerCache).map(key => ({ key, ...adminLedgerCache[key] }));
    rows.sort((a, b) => new Date(b.appliedDate || 0) - new Date(a.appliedDate || 0));

    const filtered = rows.filter(l => {
        if (filter === 'minor') { if (!l.isMinor) return false; }
        else if (filter !== 'all' && l.status !== filter) return false;
        if (search) {
            const haystack = [l.loanId, l.name, l.accNo, l.email, l.phone, l.guardianName, l.guardianEmail, l.guardianPhone]
                .filter(Boolean).join(' ').toLowerCase();
            if (haystack.indexOf(search) === -1) return false;
        }
        return true;
    });

    if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="7">
            <div class="empty-state"><span class="material-symbols-rounded">inbox</span>
            <h4>No matching contracts</h4><p>Adjust your filters or search query.</p></div>
        </td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(l => {
        const minorChip = l.isMinor ? '<span class="chip chip-minor" style="margin-left:6px;">Minor</span>' : '';
        return `
            <tr>
                <td data-label="ID"><span class="cell-id">${Util.escape(l.loanId)}</span></td>
                <td data-label="Entity">
                    <div class="cell-entity">
                        <strong>${Util.escape(l.name)}${minorChip}</strong>
                        <span>${Util.escape(l.accNo || '')}</span>
                    </div>
                </td>
                <td data-label="Capital">${Util.formatINR(l.amount)}</td>
                <td data-label="Term">${Util.escape(l.tenure)}M</td>
                <td data-label="Rem/Total">${Util.escape(l.remainingEMIs)}/${Util.escape(l.tenure)}</td>
                <td data-label="State"><span class="chip chip-${String(l.status || '').toLowerCase()}">${Util.escape(l.status)}</span></td>
                <td data-label="Directives">
                    <div class="action-stack">
                        <button class="btn btn-surface btn-xs" onclick="openViewDetails('${l.key}')">
                            <span class="material-symbols-rounded">visibility</span> View Details
                        </button>
                        ${l.status === 'Pending' ? `
                            <button class="btn btn-success btn-xs" onclick="adminStateUpdate('${l.key}', 'Approved')">
                                <span class="material-symbols-rounded">check</span> Approve
                            </button>
                            <button class="btn btn-danger btn-xs" onclick="adminStateUpdate('${l.key}', 'Rejected')">
                                <span class="material-symbols-rounded">close</span> Reject
                            </button>` : ''}
                        ${l.isActive && l.remainingEMIs > 0 ? `
                            <button class="btn btn-primary btn-xs" onclick="prepForceEMI('${l.key}')">
                                <span class="material-symbols-rounded">payments</span> EMI
                            </button>` : ''}
                        ${l.isActive && l.remainingEMIs === 1 ? `
                            <button class="btn btn-danger btn-xs" onclick="prepForeclosure('${l.key}')">
                                <span class="material-symbols-rounded">gavel</span> Foreclose
                            </button>` : ''}
                    </div>
                </td>
            </tr>`;
    }).join('');
}
function financeApprovalErrorDetails(err){
    const code=String(err?.code||'').toLowerCase();
    if(code.includes('permission-denied'))return 'This Firebase login is not in the adminAuthUids allowlist. Add its Firebase Authentication UID in Realtime Database using the Firebase Console.';
    if(code.includes('unauthenticated'))return 'Firebase login expired. Please sign in again.';
    if(code.includes('not-found'))return 'Finance Cloud Functions are not deployed in asia-south1. Deploy the shared backend from the ZIP.';
    if(code.includes('failed-precondition'))return String(err?.message||'Loan is not eligible, linked customer UID is missing, or funds were already processed.');
    if(code.includes('internal'))return 'The finance backend returned an internal error. Check Firebase Functions logs and the configured adminAuthUids; no approval has been confirmed.';
    if(code.includes('unavailable')||code.includes('deadline-exceeded'))return 'Finance backend unavailable. Verify deployment in asia-south1 and try again.';
    return String(err?.message||'Unable to process loan decision.');
}
async function financeApprovalHealthHint(){
    try {
        const health=await firebase.app().functions('asia-south1').httpsCallable('financeHealthCheck')({});
        const result=health.data||{};
        if(result.deployed&&result.adminAuthorized===false)return ' Backend check: current Firebase UID is not authorized in adminAuthUids.';
        if(result.deployed)return ' Backend connected; check Functions logs for the failing loan validation.';
    }catch(e){
        const code=String(e?.code||'').toLowerCase();
        if(code.includes('not-found'))return ' Finance backend health check not deployed; deploy updated Cloud Functions.';
        if(code.includes('unauthenticated'))return ' Firebase session is not authenticated.';
        return ' Backend health check also failed ('+(code||'connection error')+').';
    }
    return '';
}
async function adminStateUpdate(key, state) {
    if (!activeUser || String(activeUser.role || '').toLowerCase() !== 'admin' || !auth.currentUser) {
        return Util.toast('Authorized admin sign-in required.', 'error');
    }
    const id = String(key || '').trim();
    if (!/^LN[A-Za-z0-9_-]{4,40}$/.test(id)) return Util.toast('Invalid loan number.', 'error');
    if (state !== 'Approved' && state !== 'Rejected') return Util.toast('Invalid loan action.', 'error');
    Util.showLoad(state === 'Approved' ? 'Approving loan and crediting customer wallet' : 'Recording loan decision');
    try {
        if (!firebase.functions) throw new Error('Firebase Functions SDK is not loaded.');
        const fn = firebase.app().functions('asia-south1').httpsCallable(
            state === 'Approved' ? 'financeApproveAndCredit' : 'financeDeclineLoan'
        );
        const response = await fn({ loanId: id });
        const result = response.data || {};
        Util.toast(state === 'Approved'
            ? ('Loan approved; ' + Util.formatINR(result.amount || 0) + ' credited to the PlaycodeX wallet. Reference: ' + (result.transactionId || id))
            : 'Loan declined and customer notified.', 'success');
        if (typeof fetchAdminLedger === 'function') fetchAdminLedger();
    } catch (err) {
        console.error('Financial approval failed', err);
        const diagnostic = await financeApprovalHealthHint();
        Util.toast('Loan decision failed: ' + financeApprovalErrorDetails(err) + diagnostic, 'error');
    } finally {
        Util.hideLoad();
    }
}

/* ==========================================================================
   ADMIN · VIEW DETAILS
   ========================================================================== */
function openViewDetails(key) {
    const l = adminLedgerCache[key];
    if (!l) { Util.toast('Contract record unavailable.', 'error'); return; }
    activeDetailLoanKey = key;
    activeDetailLoanData = l;

    const sub = document.getElementById('detailModalSub');
    if (sub) sub.innerText = 'Contract ' + (l.loanId || '') + ' · Submitted ' + Util.formatDateTime(l.appliedDate);

    const body = document.getElementById('detailModalBody');
    const totalPaid = (Number(l.completedEMIs) || 0) * (Number(l.emi) || 0);
    const totalDue = (Number(l.remainingEMIs) || 0) * (Number(l.emi) || 0);
    const progressPct = l.tenure ? Math.round(((l.tenure - l.remainingEMIs) / l.tenure) * 100) : 0;
    const feeModeText = (l.feeMode === 'emi') ? 'Added to EMI' : 'Paid Upfront';
    const subtotal = (l.subtotal !== undefined && l.subtotal !== null)
        ? Number(l.subtotal)
        : (Number(l.amount) || 0) + (Number(l.interestTotal) || 0);

    const guardianSection = l.isMinor ? `
        <div class="detail-section">
            <div class="section-label">
                <span class="material-symbols-rounded" style="font-size:16px;color:var(--amber);">escalator_warning</span>
                Parent / Legal Guardian Record
            </div>
            <div class="guardian-panel">
                <div class="detail-grid">
                    <div class="detail-item"><div class="detail-key">Guardian Full Name</div><div class="detail-val">${Util.escape(l.guardianName) || '—'}</div></div>
                    <div class="detail-item"><div class="detail-key">Guardian Email</div><div class="detail-val">${Util.escape(l.guardianEmail) || '—'}</div></div>
                    <div class="detail-item"><div class="detail-key">Guardian Contact No.</div><div class="detail-val mono">${l.guardianPhone ? '+91 ' + Util.escape(l.guardianPhone) : '—'}</div></div>
                </div>
            </div>
        </div>` : '';

    body.innerHTML = `
        <div class="print-head">
            <div>
                <div class="print-head-title">PlaycodeX Finance — Contract Dossier</div>
                <div class="print-head-sub">${Util.escape(l.loanId || '')} &nbsp;·&nbsp; ${Util.escape(l.accNo || '')}</div>
            </div>
            <div class="print-head-right">
                <div>Generated: ${new Date().toLocaleString('en-IN')}</div>
                <div>PlaycodeX Systems · Markus John &amp; Vijay Kushwah</div>
            </div>
        </div>

        <div class="detail-hero">
            <div class="detail-avatar">${Util.initials(l.name)}</div>
            <div class="detail-hero-info">
                <div class="detail-hero-name">${Util.escape(l.name) || 'Unknown Applicant'}</div>
                <div class="detail-hero-meta">${Util.escape(l.accNo || '')} · ${Util.escape(l.loanId || '')}</div>
            </div>
            <div class="detail-hero-chips">
                <span class="chip chip-${String(l.status || '').toLowerCase()}">${Util.escape(l.status)}</span>
                ${l.isMinor ? '<span class="chip chip-minor">Minor Applicant</span>' : ''}
                ${l.isActive ? '<span class="chip chip-active">Yielding</span>' : ''}
            </div>
        </div>

        <div class="detail-section">
            <div class="section-label">
                <span class="material-symbols-rounded" style="font-size:16px;color:var(--blue-hi);">badge</span>
                KYC &amp; Applicant Identity
            </div>
            <div class="detail-grid">
                <div class="detail-item"><div class="detail-key">Full Legal Name</div><div class="detail-val">${Util.escape(l.name) || '—'}</div></div>
                <div class="detail-item"><div class="detail-key">Declared Age</div><div class="detail-val ${l.isMinor ? 'am' : ''}">${Util.escape(l.age)} years${l.isMinor ? ' (Minor)' : ''}</div></div>
                <div class="detail-item"><div class="detail-key">Email Address</div><div class="detail-val">${Util.escape(l.email) || '—'}</div></div>
                <div class="detail-item"><div class="detail-key">Mobile Number</div><div class="detail-val mono">${l.phone ? '+91 ' + Util.escape(l.phone) : '—'}</div></div>
                <div class="detail-item full"><div class="detail-key">Residential Address</div><div class="detail-val">${Util.escape(l.address) || '—'}</div></div>
            </div>
        </div>

        ${guardianSection}

        <div class="detail-section">
            <div class="section-label">
                <span class="material-symbols-rounded" style="font-size:16px;color:var(--emerald);">account_balance</span>
                Contract Financials
            </div>
            <div class="detail-grid">
                <div class="detail-item"><div class="detail-key">Contract ID</div><div class="detail-val mono bl">${Util.escape(l.loanId)}</div></div>
                <div class="detail-item"><div class="detail-key">Facility Type</div><div class="detail-val">${Util.escape(l.type)} Facility</div></div>
                <div class="detail-item"><div class="detail-key">Principal Sanctioned</div><div class="detail-val big bl">${Util.formatINR(l.amount)}</div></div>
                <div class="detail-item"><div class="detail-key">Tenure</div><div class="detail-val">${Util.escape(l.tenure)} Months</div></div>
                <div class="detail-item"><div class="detail-key">Interest Rate (p.a.)</div><div class="detail-val am">${Number(l.interestRate || 0).toFixed(2)}%</div></div>
                <div class="detail-item"><div class="detail-key">Monthly Instalment</div><div class="detail-val">${Util.formatINR(l.emi)}</div></div>
                <div class="detail-item"><div class="detail-key">Total Interest</div><div class="detail-val rd">${Util.formatINR(l.interestTotal || 0)}</div></div>
                <div class="detail-item"><div class="detail-key">Sub-Total (P + I)</div><div class="detail-val">${Util.formatINR(subtotal)}</div></div>
                <div class="detail-item"><div class="detail-key">Processing Fee</div><div class="detail-val">${Util.formatINR(l.processingFee || 0)}</div></div>
                <div class="detail-item"><div class="detail-key">Fee Handling</div><div class="detail-val bl">${feeModeText}</div></div>
                <div class="detail-item"><div class="detail-key">Total payable (including fee)</div><div class="detail-val big em">${Util.formatINR(l.totalPayable || 0)}</div></div>
                <div class="detail-item"><div class="detail-key">Credit Score @ Application</div><div class="detail-val">${Util.escape(l.creditScoreSnapshot || '—')}</div></div>
            </div>
        </div>

        <div class="detail-section">
            <div class="section-label">
                <span class="material-symbols-rounded" style="font-size:16px;color:var(--violet);">timeline</span>
                Repayment Progress
            </div>
            <div class="detail-grid" style="margin-bottom:14px;">
                <div class="detail-item"><div class="detail-key">Instalments Paid</div><div class="detail-val">${Util.escape(l.completedEMIs)} / ${Util.escape(l.tenure)}</div></div>
                <div class="detail-item"><div class="detail-key">Instalments Remaining</div><div class="detail-val">${Util.escape(l.remainingEMIs)}</div></div>
                <div class="detail-item"><div class="detail-key">Amount Recovered</div><div class="detail-val em">${Util.formatINR(totalPaid)}</div></div>
                <div class="detail-item"><div class="detail-key">Outstanding Balance</div><div class="detail-val am">${Util.formatINR(totalDue)}</div></div>
                <div class="detail-item"><div class="detail-key">Next Due Date</div><div class="detail-val">${Util.formatDate(l.nextEmiDate)}</div></div>
                <div class="detail-item"><div class="detail-key">Late Payment Events</div><div class="detail-val ${l.latePayments ? 'rd' : ''}">${Util.escape(l.latePayments || 0)}</div></div>
            </div>
            <div class="mini-progress" style="height:10px;"><div class="mini-progress-bar" style="width:${progressPct}%"></div></div>
            <div class="flex-between mt-2">
                <span class="fs-12 text-dim">Repayment Progress</span>
                <span class="fs-12 fw-700 text-blue">${progressPct}%</span>
            </div>
        </div>

        <div class="detail-section">
            <div class="section-label">
                <span class="material-symbols-rounded" style="font-size:16px;color:var(--txt-2);">history</span>
                Audit Trail
            </div>
            <div class="detail-grid">
                <div class="detail-item"><div class="detail-key">Application Submitted</div><div class="detail-val">${Util.formatDateTime(l.appliedDate)}</div></div>
                <div class="detail-item"><div class="detail-key">Approval Timestamp</div><div class="detail-val">${l.approvedDate ? Util.formatDateTime(l.approvedDate) : 'Awaiting underwriting'}</div></div>
                <div class="detail-item"><div class="detail-key">Record Key</div><div class="detail-val mono fs-12">${Util.escape(key)}</div></div>
            </div>
        </div>
    `;

    const actionBtn = document.getElementById('detailActionBtn');
    if (l.status === 'Pending') {
        actionBtn.classList.remove('hidden');
        actionBtn.innerHTML = '<span class="material-symbols-rounded">check_circle</span> Approve Contract';
    } else if (l.isActive && l.remainingEMIs > 0) {
        actionBtn.classList.remove('hidden');
        actionBtn.innerHTML = '<span class="material-symbols-rounded">payments</span> Record Instalment';
    } else {
        actionBtn.classList.add('hidden');
    }

    openModal('modal-details');
}
async function detailApproveFromModal() {
    const l = activeDetailLoanData;
    if (!l) return;
    if (l.status === 'Pending') {
        await adminStateUpdate(activeDetailLoanKey, 'Approved');
        closeModal('modal-details');
    } else if (l.isActive && l.remainingEMIs > 0) {
        closeModal('modal-details');
        prepForceEMI(activeDetailLoanKey);
    }
}

/* ==========================================================================
   ADMIN · RATE MANAGER
   ========================================================================== */
function openInterestModal() {
    if (!interestRatesLoaded) return Util.toast('Could not load saved rates. Changes are blocked to protect existing configuration.', 'error');
    rateDraftOrigin = JSON.stringify(interestMatrix);
    draftMatrix = {};
    Object.keys(interestMatrix).forEach(k => { draftMatrix[k] = Number(interestMatrix[k]); });
    renderRateRows();
    openModal('modal-rates');
}
function renderRateRows() {
    const wrap = document.getElementById('rateRows');
    if (!wrap) return;
    const keys = Object.keys(draftMatrix).map(Number).sort((a, b) => a - b);
    if (!keys.length) {
        wrap.innerHTML = '<div class="text-muted fs-13">No tenure configured. Add one below.</div>';
        return;
    }
    wrap.innerHTML = keys.map(k => `
        <div class="rate-row">
            <div class="rate-meta">
                <div class="rate-dur">${k} Month${k > 1 ? 's' : ''}</div>
                <div class="rate-sub">Reducing balance · per annum</div>
            </div>
            <div class="rate-current ${Number(draftMatrix[k]) === 0 ? 'zero' : ''}">
                ${Number(draftMatrix[k]).toFixed(2)}%
            </div>
            <input type="number" class="form-control rate-input"
                   data-tenure="${k}" value="${Number(draftMatrix[k])}"
                   step="0.25" min="0" max="60"
                   oninput="onRateInput(this)">
            <button class="icon-btn danger" onclick="removeTenureFromDraft(${k})" title="Remove tenure">
                <span class="material-symbols-rounded">delete</span>
            </button>
        </div>
    `).join('');
}
function onRateInput(input) {
    const tenure = parseInt(input.dataset.tenure, 10);
    const val = parseFloat(input.value);
    draftMatrix[tenure] = isNaN(val) ? 0 : val;
    const row = input.closest('.rate-row');
    if (row) {
        const cur = row.querySelector('.rate-current');
        if (cur) {
            cur.innerText = (isNaN(val) ? 0 : val).toFixed(2) + '%';
            cur.classList.toggle('zero', (!val || val <= 0));
        }
    }
}
function removeTenureFromDraft(tenure) {
    delete draftMatrix[tenure];
    renderRateRows();
    Util.toast('Tenure ' + tenure + 'M removed from draft.', 'info');
}
function addTenureToDraft() {
    const durEl = document.getElementById('newTenureVal');
    const rateEl = document.getElementById('newTenureRate');
    const dur = parseInt(durEl.value, 10);
    const rate = parseFloat(rateEl.value);
    if (isNaN(dur) || dur < 1 || dur > 60) { Util.toast('Duration must be between 1 and 60 months.', 'error'); return; }
    if (isNaN(rate) || rate < 0 || rate > 60) { Util.toast('Rate must be between 0 and 60 percent.', 'error'); return; }
    if (draftMatrix[dur] !== undefined) { Util.toast('That duration already exists in the matrix.', 'error'); return; }
    draftMatrix[dur] = rate;
    durEl.value = '';
    rateEl.value = '';
    renderRateRows();
    Util.toast(dur + 'M tenure added to draft.', 'success');
}
async function saveInterestMatrix() {
    const uid = getFirebaseUid();
    if (!uid || !activeUser || String(activeUser.role || '').toLowerCase() !== 'admin') {
        Util.toast('Secure Firebase session not found. Sign in with the authorized Google admin account.', 'error');
        return;
    }

    const keys = Object.keys(draftMatrix);
    if (!keys.length) {
        Util.toast('At least one tenure is required.', 'error');
        return;
    }

    const cleanMatrix = {};
    for (const key of keys) {
        const tenure = Number.parseInt(key, 10);
        const rate = Number.parseFloat(draftMatrix[key]);
        if (!Number.isInteger(tenure) || tenure < 1 || tenure > 60 ||
            !Number.isFinite(rate) || rate < 0 || rate > 60) {
            Util.toast('Invalid tenure/rate found in the matrix.', 'error');
            return;
        }
        cleanMatrix[String(tenure)] = rate;
    }

    Util.showLoad('Publishing rate matrix');
    try {
        const ref = db.ref('adminSettings/interestMatrix');
        const before = await ref.once('value');
        if (!before.exists()) throw new Error('Saved rate configuration is missing; refusing to overwrite.');
        const live = {};
        for (const [k,v] of Object.entries(before.val() || {})) live[k] = Number.parseFloat(v);
        if (JSON.stringify(live) !== rateDraftOrigin) throw new Error('Rates were updated elsewhere. Reopen the rate manager to review current values.');
        await ref.set(cleanMatrix);

        const verify = await ref.once('value');
        if (!verify.exists()) throw new Error('Firebase did not return the saved interest matrix.');

        const saved = verify.val() || {};
        const savedKeys = Object.keys(saved);
        for (const key of Object.keys(cleanMatrix)) {
            if (Number(saved[key]) !== Number(cleanMatrix[key])) {
                throw new Error('Saved interest matrix failed verification for ' + key + 'M.');
            }
        }

        interestMatrix = cleanMatrix;
        interestRatesLoaded = true;
        renderRatesStrip();
        buildTenureCards();
        buildSimTenureOptions();
        updateProductRates();

        Util.hideLoad();
        closeModal('modal-rates');
        Util.toast('Interest rate matrix published and verified in Firebase.', 'success');
    } catch (err) {
        console.error('INTEREST MATRIX SAVE ERROR:', err);
        Util.hideLoad();
        const detail = err && (err.message || err.code) ? (err.message || err.code) : 'Unknown Firebase error';
        Util.toast('Interest matrix was not saved: ' + detail, 'error');
    }
}
function renderRatesStrip() {
    const strip = document.getElementById('ratesStrip');
    if (!strip) return;
    const keys = Object.keys(interestMatrix).map(Number).sort((a, b) => a - b);
    if (!keys.length) {
        strip.innerHTML = '<div class="text-muted fs-13">' + (interestRatesLoaded ? 'No rates configured.' : 'Loading rates…') + '</div>';
        return;
    }
    strip.innerHTML = keys.map(k => `
        <div class="rate-pill">
            <div class="rate-pill-dur">${k} Month${k > 1 ? 's' : ''}</div>
            <div class="rate-pill-val">${Number(interestMatrix[k]).toFixed(2)}%</div>
        </div>
    `).join('');
}
function buildSimTenureOptions() {
    const sel = document.getElementById('simTenure');
    if (!sel) return;
    const keys = Object.keys(interestMatrix).map(Number).sort((a, b) => a - b);
    const current = sel.value;
    sel.innerHTML = keys.map(k => `<option value="${k}">${k} Months</option>`).join('');
    if (current && keys.indexOf(parseInt(current, 10)) !== -1) sel.value = current;
    runRateSimulation();
}
function runRateSimulation() {
    const amtEl = document.getElementById('simAmount');
    const tenEl = document.getElementById('simTenure');
    if (!amtEl || !tenEl) return;
    const amount = parseFloat(amtEl.value) || 0;
    const tenure = parseInt(tenEl.value, 10);
    const rate = Number(interestMatrix[tenure]) || 0;
    const calc = Util.calcEMI(amount, rate, tenure);
    document.getElementById('simRate').innerText = rate.toFixed(2) + '%';
    document.getElementById('simEmi').innerText = Util.formatINR(calc.emi);
    document.getElementById('simInterest').innerText = Util.formatINR(calc.interest);
    document.getElementById('simTotal').innerText = Util.formatINR(calc.total);
}
function switchAdminTab(tab, btnEl) {
    currentAdminTab = tab;
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById('panel-' + tab);
    if (panel) panel.classList.add('active');
    document.querySelectorAll('.nav-pill[data-admintab]').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    if (tab === 'rates') { renderRatesStrip(); buildSimTenureOptions(); }
    if (tab === 'analytics') fetchAdminLedger();
}

/* ==========================================================================
   ADMIN ACTIONS
   ========================================================================== */
async function prepForceEMI(key) {
    activeAdminTargetLoan = key;
    const snap = await db.ref('loans/' + key).once('value');
    activeAdminTargetDetails = snap.val();
    document.getElementById('emiTargetId').value = key;
    document.getElementById('emiChunkAmount').value = activeAdminTargetDetails.emi;
    document.getElementById('emiPenalty').value = 0;
    openModal('modal-emi');
}
async function executeForceEMI() {
    if (!activeUser || String(activeUser.role || "").toLowerCase() !== "admin" || !auth.currentUser) return Util.toast("Admin authorization required.", "error");
    if (!activeAdminTargetLoan) return;
    Util.showLoad('Posting instalment entry');
    const penalty = parseFloat(document.getElementById('emiPenalty').value) || 0;
    const remaining = (Number(activeAdminTargetDetails.remainingEMIs) || 1) - 1;
    const newStatus = remaining <= 0 ? 'Completed' : 'Approved';
    let nextDate = new Date(activeAdminTargetDetails.nextEmiDate);
    if (isNaN(nextDate.getTime())) nextDate = new Date();
    nextDate.setMonth(nextDate.getMonth() + 1);

    const update = {
        remainingEMIs: remaining,
        completedEMIs: (Number(activeAdminTargetDetails.completedEMIs) || 0) + 1,
        status: newStatus,
        isActive: newStatus !== 'Completed',
        nextEmiDate: nextDate.toISOString()
    };
    if (penalty > 0) update.latePayments = (Number(activeAdminTargetDetails.latePayments) || 0) + 1;

    try {
        const notification = createPlaycodeXNotification(String(activeAdminTargetDetails.accNo),
            remaining <= 0 ? 'Loan repayment completed' : 'EMI payment recorded',
            'Loan ' + (activeAdminTargetDetails.loanId || activeAdminTargetLoan) +
            ' | EMI ' + Util.formatINR(activeAdminTargetDetails.emi) +
            ' recorded | Instalments paid ' + update.completedEMIs + '/' + activeAdminTargetDetails.tenure +
            ' | Remaining ' + remaining +
            (remaining > 0 ? ' | Next due ' + nextDate.toLocaleDateString('en-IN') : ' | Loan marked completed') +
            (penalty > 0 ? ' | Late payment penalty ' + Util.formatINR(penalty) : '') + '.');
        const changes = {[notification.path]: notification.value};
        for (const [field, value] of Object.entries(update)) changes['loans/' + activeAdminTargetLoan + '/' + field] = value;
        await db.ref().update(changes);
        Util.hideLoad();
        closeModal('modal-emi');
        Util.toast('Instalment committed to ledger.', 'success');
    } catch (err) {
        console.error(err);
        Util.hideLoad();
        Util.toast('Failed to post instalment.', 'error');
    }
}
async function prepForeclosure(key) {
    activeAdminTargetLoan = key;
    const snap = await db.ref('loans/' + key).once('value');
    activeAdminTargetDetails = snap.val();
    const perMonth = (Number(activeAdminTargetDetails.amount) || 0) / (Number(activeAdminTargetDetails.tenure) || 1);
    const base = perMonth * (Number(activeAdminTargetDetails.remainingEMIs) || 0);
    const withFee = base + (base * 0.02);
    document.getElementById('fcDebt').value = withFee.toFixed(2);
    document.getElementById('fcDiscount').value = 0;
    calcForeclosure();
    openModal('modal-foreclose');
}
function calcForeclosure() {
    const debt = parseFloat(document.getElementById('fcDebt').value) || 0;
    const discount = parseFloat(document.getElementById('fcDiscount').value) || 0;
    document.getElementById('fcFinal').value = Math.max(0, debt - discount).toFixed(2);
}
async function executeForeclosure() {
    if (!activeUser || String(activeUser.role || "").toLowerCase() !== "admin" || !auth.currentUser) return Util.toast("Admin authorization required.", "error");
    if (!activeAdminTargetLoan) return;
    Util.showLoad('Processing foreclosure');
    try {
        const notification = createPlaycodeXNotification(String(activeAdminTargetDetails.accNo),
            'Loan foreclosure recorded', 'Your loan ' + (activeAdminTargetDetails.loanId || activeAdminTargetLoan) +
            ' is marked completed after foreclosure. Review your loan account for details.');
        await db.ref().update({
            ['loans/' + activeAdminTargetLoan + '/status']: 'Completed',
            ['loans/' + activeAdminTargetLoan + '/isActive']: false,
            ['loans/' + activeAdminTargetLoan + '/remainingEMIs']: 0,
            ['loans/' + activeAdminTargetLoan + '/completedEMIs']: Number(activeAdminTargetDetails.tenure) || 0,
            ['loans/' + activeAdminTargetLoan + '/foreclosed']: true,
            ['loans/' + activeAdminTargetLoan + '/foreclosedDate']: new Date().toISOString(),
            [notification.path]: notification.value
        });
        Util.hideLoad();
        closeModal('modal-foreclose');
        Util.toast('Contract foreclosed successfully.', 'success');
    } catch (err) {
        console.error(err);
        Util.hideLoad();
        Util.toast('Foreclosure failed.', 'error');
    }
}
async function executeSettlementOverride() {
    if (!activeUser || String(activeUser.role || "").toLowerCase() !== "admin" || !auth.currentUser) return Util.toast("Admin authorization required.", "error");
    const id = document.getElementById('setLoanId').value.trim();
    const amt = parseFloat(document.getElementById('setAmount').value);
    const ten = parseInt(document.getElementById('setTenure').value, 10);
    if (!id || isNaN(amt) || amt <= 0 || isNaN(ten)) { Util.toast('Please provide a valid settlement payload.', 'error'); return; }
    Util.showLoad('Applying settlement override');
    try {
        await db.ref('loans/' + id).update({
            status: 'Settled',
            isActive: false,
            remainingEMIs: 0,
            settlementAmt: amt,
            settlementTenure: ten,
            settledDate: new Date().toISOString()
        });
        Util.hideLoad();
        closeModal('modal-settlement');
        Util.toast('Settlement override deployed.', 'success');
        document.getElementById('setLoanId').value = '';
        document.getElementById('setAmount').value = '';
    } catch (err) {
        console.error(err);
        Util.hideLoad();
        Util.toast('Override execution failed.', 'error');
    }
}
async function executeScoreInjection() {
    if (!activeUser || String(activeUser.role || "").toLowerCase() !== "admin" || !auth.currentUser) return Util.toast("Admin authorization required.", "error");
    const acc = document.getElementById('scoreAccNo').value.trim();
    const score = parseInt(document.getElementById('scoreNewVal').value, 10);
    if (!acc) { Util.toast('Enter a target account number.', 'error'); return; }
    if (isNaN(score) || score < 100 || score > 800) { Util.toast('Score must be between 100 and 800.', 'error'); return; }
    Util.showLoad('Injecting trust index');
    try {
        const snap = await db.ref('loans').orderByChild('accNo').equalTo(acc).once('value');
        if (!snap.exists()) { Util.hideLoad(); Util.toast('No contracts found for that account.', 'error'); return; }
        const updates = {};
        snap.forEach(child => { updates['loans/' + child.key + '/creditScoreOverride'] = score; });
        await db.ref().update(updates);
        Util.hideLoad();
        closeModal('modal-score');
        Util.toast('Trust matrix calibrated to ' + score + '.', 'success');
        document.getElementById('scoreAccNo').value = '';
        document.getElementById('scoreNewVal').value = '';
    } catch (err) {
        console.error(err);
        Util.hideLoad();
        Util.toast('Calibration aborted.', 'error');
    }
}
async function saveAdminConfig() {
    if (!auth.currentUser || !activeUser || String(activeUser.role || '').toLowerCase() !== 'admin') {
        return Util.toast('An authorized admin session is required.', 'error');
    }
    if (!processingFeeLoaded) return Util.toast('The current fee is still unavailable. Changes are disabled to avoid resetting the saved value.', 'error');
    const input = document.getElementById('confFeeInput');
    const raw = String(input?.value ?? '').trim();
    if (!raw) return Util.toast('Enter a processing fee.', 'error');
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 1000000 || Math.abs(Math.round(value * 100) - value * 100) > 1e-7) {
        return Util.toast('Enter a valid non-negative rupee amount with up to 2 decimal places.', 'error');
    }
    const fee = Math.round(value * 100) / 100;
    const btn = document.querySelector('#modal-settings .modal-foot .btn-primary');
    if (btn) btn.disabled = true;
    Util.showLoad('Saving fee configuration');
    try {
        const ref = db.ref('adminSettings/processingFee');
        // Re-read current state; write ONLY the fee node, never other adminSettings/interestMatrix.
        const before = await ref.once('value');
        if ((before.exists() && Number(before.val()) !== Number(feeDraftOrigin)) || (!before.exists() && processingFeeSource === 'saved')) {
            applyFeeSnapshot(before);
            throw new Error('Fee was modified elsewhere. The latest value is now shown; please review before saving.');
        }
        await ref.set(fee);
        const verify = await ref.once('value');
        if (!verify.exists() || Number(verify.val()) !== fee) throw new Error('Saved amount did not pass database verification.');
        applyFeeSnapshot(verify);
        closeModal('modal-settings');
        Util.toast('Processing fee saved and verified: ' + Util.formatINR(fee), 'success');
    } catch (err) {
        Util.toast('Fee was not confirmed: ' + (err.message || err), 'error');
        console.error('Processing fee save failed:', err);
    } finally {
        Util.hideLoad();
        if (btn) btn.disabled = false;
    }
}

/* ==========================================================================
   BOOT
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
    // Clear field-level errors as soon as the applicant edits the field.
    document.querySelectorAll('#sec-1 input, #sec-1 textarea').forEach(field => {
        field.addEventListener('input', () => {
            if (field.id && field.id !== 'appAge') setFieldInvalid(field.id, false);
        });
    });
    navigate('login');
    toggleLoginMode('options');

    renderRatesStrip();
    buildSimTenureOptions();
    updateProductRates();
    updateConfigHealth();
    renderDashboardRecent([]);
    updateMyLoansFilterCounts([]);
    setTimeout(() => updateScoreRing(283), 300);

    initializeFirebaseAuth();
});
