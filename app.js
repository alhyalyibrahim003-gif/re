// ========== التحقق من تسجيل الدخول ==========
var userStr = sessionStorage.getItem("user");
if (!userStr) {
    window.location.href = "index.html";
}
var user = JSON.parse(userStr);

document.getElementById("displayName").innerText = user.name;
document.getElementById("displayAge").innerText = user.age;

// ========== رابط Google Apps Script ==========
var GAS_URL = "https://script.google.com/macros/s/your-id/exec"; // استبدل برابطك

// ========== إعدادات Firebase ==========
var firebaseConfig = {
    apiKey: "AIzaSyAihDkvyBa8XaDJRNvuPHo2n-_sY3KsR-k",
    authDomain: "testy-87676.firebaseapp.com",
    databaseURL: "https://testy-87676-default-rtdb.firebaseio.com",
    projectId: "testy-87676",
    storageBucket: "testy-87676.firebasestorage.app",
    messagingSenderId: "281875165600",
    appId: "1:281875165600:web:41263c687d86e8d7e074c5"
};
firebase.initializeApp(firebaseConfig);
var db = firebase.database();
var onlineRef = db.ref("online-users");

// ========== إعدادات PeerJS ==========
var peer = new Peer({
    config: {
        'iceServers': [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ]
    }
});

// ========== عناصر الصفحة ==========
var remoteVideo = document.getElementById("remote");
var localVideo = document.getElementById("local");
var myIdSpan = document.getElementById("myId");
var onlineListDiv = document.getElementById("onlineList");
var chatInput = document.getElementById("chatInput");
var sendBtn = document.getElementById("sendBtn");
var messagesDiv = document.getElementById("messages");
var muteBtn = document.getElementById("muteBtn");
var flipBtn = document.getElementById("flip");
var resolutionSelect = document.getElementById("resolution");
var endCallBtn = document.getElementById("endCallBtn");
var logoutBtn = document.getElementById("logout");
var logoutDialog = document.getElementById("logoutDialog");
var confirmLogoutBtn = document.getElementById("confirmLogout");
var cancelLogoutBtn = document.getElementById("cancelLogout");
var suspendedDialog = document.getElementById("suspendedDialog");
var suspendedOkBtn = document.getElementById("suspendedOkBtn");
var suspendedMessage = document.querySelector("#suspendedDialog p"); // للوصول إلى نص الرسالة
var emojiBtn = document.getElementById("emojiBtn");
var emojiPicker = document.getElementById("emojiPicker");
var emojis = document.querySelectorAll(".emoji");

// ========== نظام تبديل الوضع الداكن/الفاتح ==========
var themeToggle = document.getElementById("themeToggle");
var currentTheme = localStorage.getItem("theme") || "dark";

function setTheme(theme) {
    if (theme === "light") {
        document.body.classList.add("light-mode");
        if (themeToggle) themeToggle.innerText = "☀️";
    } else {
        document.body.classList.remove("light-mode");
        if (themeToggle) themeToggle.innerText = "🌙";
    }
    localStorage.setItem("theme", theme);
}

if (themeToggle) {
    themeToggle.addEventListener("click", function() {
        var newTheme = document.body.classList.contains("light-mode") ? "dark" : "light";
        setTheme(newTheme);
    });
}
setTheme(currentTheme);

// ========== متغيرات عامة ==========
var localStream = null;
var currentCall = null;
var currentConnection = null;
var currentCallPeerId = null;
var useFrontCamera = true;
var isMuted = false;
var myPeerId = null;
var heartbeatInterval = null;
var statusCheckInterval = null; // للتحقق الدوري من حالة الحساب

// دقة الفيديو الافتراضية (480p)
var currentResolution = {
    width: { ideal: 854 },
    height: { ideal: 480 }
};

if (endCallBtn) endCallBtn.classList.add("hidden");

// ========== دوال مساعدة للدقة ==========
function getResolutionConstraints(resValue) {
    switch (resValue) {
        case "144": return { width: { ideal: 256 }, height: { ideal: 144 } };
        case "240": return { width: { ideal: 426 }, height: { ideal: 240 } };
        case "360": return { width: { ideal: 640 }, height: { ideal: 360 } };
        case "480": return { width: { ideal: 854 }, height: { ideal: 480 } };
        case "720": return { width: { ideal: 1280 }, height: { ideal: 720 } };
        case "1080": return { width: { ideal: 1920 }, height: { ideal: 1080 } };
        default: return { width: { ideal: 854 }, height: { ideal: 480 } };
    }
}

// ========== تشغيل الكاميرا ==========
async function initCamera() {
    try {
        if (localStream) localStream.getTracks().forEach(t => t.stop());
        var constraints = {
            video: { facingMode: useFrontCamera ? "user" : "environment", ...currentResolution },
            audio: true
        };
        localStream = await navigator.mediaDevices.getUserMedia(constraints);
        localVideo.srcObject = localStream;
        localVideo.muted = true;
        localVideo.style.transform = useFrontCamera ? "scaleX(-1)" : "scaleX(1)";
        var audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = !isMuted;
        return localStream;
    } catch (err) {
        alert("خطأ في الكاميرا: " + err.message);
        throw err;
    }
}
initCamera();

// ========== تحديث مسارات الفيديو والصوت في المكالمة ==========
async function updateVideoTrackInCall() {
    if (!currentCall || !currentCall.peerConnection || !localStream) return;
    var videoTrack = localStream.getVideoTracks()[0];
    if (!videoTrack) return;
    var videoSender = currentCall.peerConnection.getSenders().find(s => s.track && s.track.kind === "video");
    if (videoSender) {
        try { await videoSender.replaceTrack(videoTrack); } catch (e) { console.error(e); }
    }
}
async function updateAudioTrackInCall() {
    if (!currentCall || !currentCall.peerConnection || !localStream) return;
    var audioTrack = localStream.getAudioTracks()[0];
    if (!audioTrack) return;
    var audioSender = currentCall.peerConnection.getSenders().find(s => s.track && s.track.kind === "audio");
    if (audioSender) {
        try { await audioSender.replaceTrack(audioTrack); } catch (e) { console.error(e); }
    }
}

// ========== تغيير الدقة ==========
resolutionSelect.addEventListener("change", async function(e) {
    currentResolution = getResolutionConstraints(e.target.value);
    try {
        await initCamera();
        await updateVideoTrackInCall();
        await updateAudioTrackInCall();
    } catch (err) { console.error("فشل تغيير الدقة:", err); }
});

// ========== قلب الكاميرا ==========
flipBtn.addEventListener("click", async function() {
    useFrontCamera = !useFrontCamera;
    try {
        await initCamera();
        await updateVideoTrackInCall();
        await updateAudioTrackInCall();
    } catch (err) { console.error("فشل قلب الكاميرا:", err); }
});

// ========== كتم الصوت ==========
muteBtn.addEventListener("click", function() {
    if (!localStream) return;
    var audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) {
        isMuted = !isMuted;
        audioTrack.enabled = !isMuted;
        muteBtn.innerText = isMuted ? "🔇" : "🔊";
        muteBtn.classList.toggle("muted", isMuted);
        if (currentCall && currentCall.peerConnection) {
            var audioSender = currentCall.peerConnection.getSenders().find(s => s.track && s.track.kind === "audio");
            if (audioSender) audioSender.replaceTrack(audioTrack).catch(e => console.error(e));
        }
    }
});

// ========== أحداث PeerJS ==========
peer.on("open", function(id) {
    myPeerId = id;
    myIdSpan.innerText = id;
    console.log("معرفك:", id);
    var userStatusRef = onlineRef.child(myPeerId);
    userStatusRef.set({ name: user.name, age: user.age, lastSeen: firebase.database.ServerValue.TIMESTAMP });
    userStatusRef.onDisconnect().remove();
    heartbeatInterval = setInterval(function() {
        userStatusRef.update({ lastSeen: firebase.database.ServerValue.TIMESTAMP });
    }, 10000);
});

peer.on("error", function(err) {
    console.error("خطأ PeerJS:", err);
    alert("خطأ في الاتصال: " + err.type);
});

peer.on("call", function(call) {
    if (!localStream) { alert("الكاميرا لم تبدأ"); return; }
    if (currentCall) currentCall.close();
    call.answer(localStream);
    call.on("stream", function(remoteStream) {
        remoteVideo.srcObject = remoteStream;
        remoteVideo.play().catch(e => console.error(e));
    });
    call.on("close", function() {
        remoteVideo.srcObject = null;
        if (endCallBtn) endCallBtn.classList.add("hidden");
        currentCall = null; currentCallPeerId = null;
    });
    currentCall = call; currentCallPeerId = call.peer;
    if (endCallBtn) endCallBtn.classList.remove("hidden");
    var conn = peer.connect(call.peer);
    conn.on("data", function(data) { displayMessage(data, "other"); });
    currentConnection = conn;
});

peer.on("connection", function(conn) {
    conn.on("data", function(data) { displayMessage(data, "other"); });
    currentConnection = conn;
});

// ========== استماع لتغييرات المتصلين ==========
onlineRef.on("value", function(snapshot) {
    var users = snapshot.val();
    onlineListDiv.innerHTML = "";
    if (!users) {
        onlineListDiv.innerHTML = "<span class='online-list-placeholder'>لا يوجد متصلون</span>";
        return;
    }
    var now = Date.now();
    var count = 0;
    for (var key in users) {
        if (key === myPeerId) continue;
        var u = users[key];
        if (u.lastSeen && (now - u.lastSeen < 30000)) {
            count++;
            var btn = document.createElement("button");
            btn.className = "user-btn";
            if (key === currentCallPeerId) btn.classList.add("active");
            btn.textContent = u.name + " (" + (u.age || "?") + ")";
            btn.onclick = (function(pid) { return function() { toggleCall(pid); }; })(key);
            onlineListDiv.appendChild(btn);
        }
    }
    if (count === 0) onlineListDiv.innerHTML = "<span class='online-list-placeholder'>لا يوجد متصلون آخرون</span>";
});

// ========== دالة الاتصال وإنهاء المكالمة ==========
function toggleCall(peerId) {
    if (!localStream) { alert("الكاميرا لم تبدأ"); return; }
    if (currentCall && currentCallPeerId === peerId) {
        currentCall.close(); if (currentConnection) currentConnection.close();
        currentCall = null; currentConnection = null; currentCallPeerId = null;
        remoteVideo.srcObject = null;
        if (endCallBtn) endCallBtn.classList.add("hidden");
        onlineRef.once("value");
    } else {
        if (currentCall) currentCall.close();
        currentCall = peer.call(peerId, localStream);
        currentCallPeerId = peerId;
        currentCall.on("stream", function(remoteStream) {
            remoteVideo.srcObject = remoteStream;
        });
        currentCall.on("close", function() {
            remoteVideo.srcObject = null;
            currentCall = null; currentConnection = null; currentCallPeerId = null;
            if (endCallBtn) endCallBtn.classList.add("hidden");
        });
        currentCall.on("error", function(err) { alert("فشل الاتصال"); });
        currentConnection = peer.connect(peerId);
        currentConnection.on("data", function(data) { displayMessage(data, "other"); });
        if (endCallBtn) endCallBtn.classList.remove("hidden");
    }
}

// ========== الدردشة ==========
function displayMessage(text, sender) {
    var msg = document.createElement("div");
    msg.className = "message" + (sender === "me" ? " me" : "");
    msg.innerText = (sender === "me" ? "أنا: " : "صديق: ") + text;
    messagesDiv.appendChild(msg);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

sendBtn.addEventListener("click", function() {
    var text = chatInput.value.trim();
    if (text === "") return;
    displayMessage(text, "me");
    if (currentConnection && currentConnection.open) {
        currentConnection.send(text);
    } else {
        alert("لا يوجد اتصال دردشة نشط");
    }
    chatInput.value = "";
});
chatInput.addEventListener("keypress", function(e) {
    if (e.key === "Enter") sendBtn.click();
});

// ========== زر إنهاء المكالمة ==========
if (endCallBtn) {
    endCallBtn.addEventListener("click", function() {
        if (currentCall) {
            currentCall.close(); if (currentConnection) currentConnection.close();
            currentCall = null; currentConnection = null; currentCallPeerId = null;
            remoteVideo.srcObject = null;
            endCallBtn.classList.add("hidden");
        }
    });
}

// ========== الإيموجي ==========
emojiBtn.addEventListener("click", function() { emojiPicker.classList.toggle("hidden"); });
emojis.forEach(function(emo) {
    emo.addEventListener("click", function() {
        chatInput.value += emo.innerText;
        emojiPicker.classList.add("hidden");
        chatInput.focus();
    });
});

// ========== التحقق الدوري من حالة الحساب (كل 30 ثانية) ==========
function checkAccountStatus() {
    fetch(GAS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ action: "checkStatus", email: user.email })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            if (data.status === "محظور") {
                showSuspendedMessage("حسابك محظور بشكل دائم. يرجى التواصل مع الدعم.", true);
            } else if (data.status === "معلق") {
                showSuspendedMessage(`حسابك معلق لمدة ${data.minutesLeft} دقيقة أخرى.`, false);
            }
            // إذا كان نشطاً، لا نفعل شيئاً
        } else {
            console.warn("فشل التحقق من الحالة:", data.error);
        }
    })
    .catch(err => console.error("خطأ في التحقق من الحالة:", err));
}

function showSuspendedMessage(message, isPermanent) {
    // إظهار مربع الحوار
    if (suspendedMessage) suspendedMessage.innerText = message;
    suspendedDialog.classList.remove("hidden");

    // إنهاء جميع المكالمات والاتصالات
    if (currentCall) {
        currentCall.close();
        if (currentConnection) currentConnection.close();
        currentCall = null; currentConnection = null; currentCallPeerId = null;
        remoteVideo.srcObject = null;
        if (endCallBtn) endCallBtn.classList.add("hidden");
    }

    // إزالة المستخدم من online-users
    if (myPeerId) onlineRef.child(myPeerId).remove();
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (statusCheckInterval) clearInterval(statusCheckInterval);

    // إذا كان حظراً دائماً، لا نعيد التحقق
    if (isPermanent) {
        // نترك المستخدم يغلق التطبيق بنفسه
    } else {
        // للحظر المؤقت، نبدأ مؤقتاً للتحقق بعد انتهاء المدة (كل 30 ثانية)
        setTimeout(() => {
            // إعادة التحقق من الحالة
            checkAccountStatus();
        }, 30000);
    }
}

// زر "حسناً" في مربع الحوار
if (suspendedOkBtn) {
    suspendedOkBtn.addEventListener("click", function() {
        suspendedDialog.classList.add("hidden");
        // إذا كان الحظر دائماً، نخرج من التطبيق
        if (suspendedMessage && suspendedMessage.innerText.includes("محظور بشكل دائم")) {
            window.location.href = "index.html";
        }
    });
}

// بدء التحقق الدوري (كل 30 ثانية)
statusCheckInterval = setInterval(checkAccountStatus, 30000);

// ========== تسجيل الخروج ==========
logoutBtn.addEventListener("click", function() { logoutDialog.classList.remove("hidden"); });
confirmLogoutBtn.addEventListener("click", function() {
    if (myPeerId) onlineRef.child(myPeerId).remove();
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (statusCheckInterval) clearInterval(statusCheckInterval);
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    if (peer) peer.destroy();
    sessionStorage.removeItem("user");
    window.location.href = "index.html";
});
cancelLogoutBtn.addEventListener("click", function() { logoutDialog.classList.add("hidden"); });

logoutDialog.addEventListener("click", function(e) { if (e.target === logoutDialog) logoutDialog.classList.add("hidden"); });
suspendedDialog.addEventListener("click", function(e) { if (e.target === suspendedDialog) suspendedDialog.classList.add("hidden"); });