/* ── Page GOSCO ── */

function renderGOSCO() {
  document.getElementById('gosco-membres').innerHTML = DB.gosco.membres.map(function(m, i) {
    return '<div class="mcard2 reveal" style="animation-delay:' + i * .07 + 's">' +
      '<div class="mcard2-img"><img src="' + m.img + '" alt="' + m.nom + '"></div>' +
      '<div class="mcard2-body">' +
      '<div class="mrole2">' + m.role  + '</div>' +
      '<div class="mname2">' + m.nom   + '</div>' +
      '<div class="mcls">'   + m.classe + '</div>' +
      '</div></div>';
  }).join('');

  document.getElementById('gosco-projets').innerHTML = DB.gosco.projets.length
    ? DB.gosco.projets.map(function(p, i) {
        var img = DB.projetImgs[i % DB.projetImgs.length];
        return '<div class="prjcard reveal">' +
          '<div class="prjcard-img"><img src="' + img + '" alt="' + p.titre + '"></div>' +
          '<div class="prjcard-body"><div class="prjtit">' + (p.icon || '🌿') + ' ' + p.titre + '</div>' +
          '<div class="prjdesc">' + p.desc + '</div></div></div>';
      }).join('')
    : '<div class="empty"><span>🚀</span><strong>Aucun projet publié</strong></div>';

  document.getElementById('gosco-actus').innerHTML = DB.gosco.actus.length
    ? DB.gosco.actus.map(function(a) {
        return '<div class="actu-it"><div class="actu-dt">' + a.date + '</div><div>' + a.texte + '</div></div>';
      }).join('')
    : '<div style="padding:18px;text-align:center;color:var(--sll);font-size:13px">Aucune actualité.</div>';

  setTimeout(initReveal, 50);
}

/* ── Espace GOSCO élève — membre / non-membre ── */
var goscoMessagesUnsub = null;

function renderGoscoGate() {
  var nm = document.getElementById('gosco-nonmember');
  var mm = document.getElementById('gosco-member');
  if (!nm || !mm || !currentStudent) return;

  if (goscoMessagesUnsub) { goscoMessagesUnsub(); goscoMessagesUnsub = null; }

  if (DB.myGoscoMembership) {
    nm.style.display = 'none'; mm.style.display = 'block';
    var nomComplet = ((currentStudent.prenom || '') + ' ' + (currentStudent.nom || '')).trim() || DB.myGoscoMembership.nom || 'Élève';
    setTxt('gosco-my-nom',  nomComplet);
    setTxt('gosco-my-role', DB.myGoscoMembership.role || 'Membre');
    renderGOSCO();
    listenGoscoMessages();
  } else {
    mm.style.display = 'none'; nm.style.display = 'block';
    var actions = document.getElementById('gosco-nm-actions');
    var req = DB.myGoscoRequest;
    if (req && req.status === 'pending') {
      setTxt('gosco-nm-title', 'Demande envoyée');
      setTxt('gosco-nm-txt', 'Votre demande d\'adhésion au GOSCO est en attente de traitement.');
      if (actions) actions.innerHTML = '';
    } else if (req && req.status === 'rejected') {
      setTxt('gosco-nm-title', 'Demande refusée');
      setTxt('gosco-nm-txt', 'Votre précédente demande d\'adhésion au GOSCO n\'a pas été retenue. Vous pouvez en renvoyer une.');
      if (actions) actions.innerHTML = '<button class="bsubmit" onclick="requestJoinGosco(this)"><i class="fas fa-paper-plane"></i> Redemander à rejoindre le GOSCO</button>';
    } else {
      setTxt('gosco-nm-title', 'Vous ne faites pas partie du GOSCO');
      setTxt('gosco-nm-txt', 'Le GOSCO est le gouvernement scolaire élu du LYNAQE.');
      if (actions) actions.innerHTML = '<button class="bsubmit" onclick="requestJoinGosco(this)"><i class="fas fa-paper-plane"></i> Demander à rejoindre le GOSCO</button>';
    }
  }
}

async function requestJoinGosco(btn) {
  if (!currentStudent) return;
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi…'; }
  var uid = currentStudent.uid;
  var data = {
    uid: uid,
    nom: ((currentStudent.prenom || '') + ' ' + (currentStudent.nom || '')).trim(),
    email: currentStudent.email || '',
    type: 'gosco',
    status: 'pending',
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  try {
    await db.collection('join-requests').doc(uid + '__gosco').set(data);
    DB.myGoscoRequest = Object.assign({ _id: uid + '__gosco' }, data);
    toast2('✅ Demande envoyée !');
    renderGoscoGate();
  } catch (e) {
    toast2('❌ ' + e.message, 'var(--red)');
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Demander à rejoindre le GOSCO'; }
  }
}

function listenGoscoMessages() {
  var cont = document.getElementById('gosco-chat-list');
  if (!cont) return;
  cont.innerHTML = '<div class="chat-empty"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>';
  goscoMessagesUnsub = db.collection('gosco-messages').orderBy('createdAt', 'asc').limit(200)
    .onSnapshot(function(snap) {
      if (snap.empty) {
        cont.innerHTML = '<div class="chat-empty">Aucun message pour le moment. Soyez le premier à écrire !</div>';
        return;
      }
      cont.innerHTML = snap.docs.map(renderChatMsg).join('');
      cont.scrollTop = cont.scrollHeight;
    }, function(err) {
      console.error('Erreur écoute messages GOSCO :', err.code, err.message);
      cont.innerHTML = '<div class="p-alert pa-info">Impossible de charger les messages.</div>';
    });
}

async function sendGoscoMessage() {
  if (!currentStudent || !DB.myGoscoMembership) return;
  var txt = gv('gosco-chat-input');
  if (!txt) return;
  var btn = document.getElementById('gosco-chat-btn');
  if (btn) btn.disabled = true;
  try {
    await db.collection('gosco-messages').add({
      message: txt,
      senderId: currentStudent.uid,
      senderName: DB.myGoscoMembership.nom,
      senderEmail: currentStudent.email || '',
      senderRole: DB.myGoscoMembership.role || 'Membre',
      goscoId: 'main',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    document.getElementById('gosco-chat-input').value = '';
  } catch (e) {
    toast2('❌ ' + e.message, 'var(--red)');
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ── Rendu d'un message de chat GOSCO ── */
function renderChatMsg(d) {
  var m = d.data();
  var dt = (m.createdAt && m.createdAt.toDate) ? m.createdAt.toDate().toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Envoi en cours…';
  var mine = currentStudent && m.senderId === currentStudent.uid;
  return '<div class="chat-msg' + (mine ? ' mine' : '') + '">' +
    '<div class="chat-msg-head"><strong>' + escHtml(m.senderName || '') + '</strong><span class="chat-msg-role">' + escHtml(m.senderRole || '') + '</span></div>' +
    '<div class="chat-msg-txt">' + escHtml(m.message) + '</div>' +
    '<div class="chat-msg-date">' + dt + '</div>' +
  '</div>';
}
