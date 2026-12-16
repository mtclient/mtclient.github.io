// ===== MT CLIENT - script di ricezione file =====
// IMPOSTAZIONI (gia' compilate, non toccare)
var CARTELLA_ID = '1bM1rkpRT8Vrip1rWbazgMZAFUEStzAlK';
var EMAIL_NOTIFICHE = 'maurotronchi.inviofile@gmail.com';
var SITO = 'https://mtclient.github.io';
var CLIENTI = {
  'vmi2vda3u1hjaoeaccnk': 'Santa Teresa',
  'w440sgao03imz6ejgrdk': 'Carlo Avicenna'
};
// ================================================

function doGet() {
  return rispondi({ ok: true, messaggio: 'MT Client attivo' });
}

function doPost(e) {
  try {
    var r = JSON.parse(e.postData.contents);
    if (!Object.prototype.hasOwnProperty.call(CLIENTI, r.token)) {
      return rispondi({ ok: false, errore: 'Link non valido' });
    }
    var cliente = CLIENTI[r.token];
    if (r.azione === 'verifica') return rispondi({ ok: true, cliente: cliente });
    if (r.azione === 'inizia') return rispondi(inizia(r, cliente));
    if (r.azione === 'blocco') return rispondi(blocco(r));
    if (r.azione === 'fine') return rispondi(fine(r, cliente));
    return rispondi({ ok: false, errore: 'Azione sconosciuta' });
  } catch (err) {
    return rispondi({ ok: false, errore: String(err) });
  }
}

function rispondi(oggetto) {
  return ContentService.createTextOutput(JSON.stringify(oggetto))
    .setMimeType(ContentService.MimeType.JSON);
}

function pulisci(nome) {
  var n = String(nome).replace(/[\\\/:*?"<>|]/g, '_').trim();
  return n.substring(0, 200) || 'senza nome';
}

function sottocartella(padre, nome) {
  var it = padre.getFoldersByName(nome);
  return it.hasNext() ? it.next() : padre.createFolder(nome);
}

function oggi() {
  return Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM-dd');
}

function cartellaGiorno(cliente) {
  var radice = DriveApp.getFolderById(CARTELLA_ID);
  return sottocartella(sottocartella(radice, pulisci(cliente)), oggi());
}

function inizia(r, cliente) {
  var parti = String(r.percorso).split('/').filter(function (x) { return x; });
  var nome = pulisci(parti[parti.length - 1]);
  var cartella = cartellaGiorno(cliente);
  for (var i = 0; i < parti.length - 1; i++) {
    cartella = sottocartella(cartella, pulisci(parti[i]));
  }
  var dimensione = Number(r.dimensione) || 0;
  if (dimensione === 0) {
    cartella.createFile(nome, '');
    return { ok: true, completo: true };
  }
  var risposta = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      Origin: SITO,
      'X-Upload-Content-Type': r.tipo || 'application/octet-stream',
      'X-Upload-Content-Length': String(dimensione)
    },
    payload: JSON.stringify({ name: nome, parents: [cartella.getId()] }),
    muteHttpExceptions: true
  });
  if (risposta.getResponseCode() !== 200) {
    throw new Error('Drive ' + risposta.getResponseCode() + ': ' + risposta.getContentText());
  }
  var h = risposta.getHeaders();
  return { ok: true, completo: false, sessione: h['Location'] || h['location'] };
}

function blocco(r) {
  if (String(r.sessione).indexOf('https://www.googleapis.com/upload/drive/v3/files?') !== 0) {
    throw new Error('Sessione non valida');
  }
  var byte = Utilities.base64Decode(r.dati);
  var inizio = Number(r.inizio);
  var totale = Number(r.totale);
  var ultimo = inizio + byte.length - 1;
  var risp = UrlFetchApp.fetch(r.sessione, {
    method: 'put',
    contentType: 'application/octet-stream',
    headers: { 'Content-Range': 'bytes ' + inizio + '-' + ultimo + '/' + totale },
    payload: byte,
    muteHttpExceptions: true,
    followRedirects: false
  });
  var codice = risp.getResponseCode();
  if (codice === 308) return { ok: true, completo: false };
  if (codice === 200 || codice === 201) return { ok: true, completo: true };
  throw new Error('Drive ' + codice + ': ' + risp.getContentText());
}

function fine(r, cliente) {
  var elenco = (r.file || []).map(String);
  var errori = (r.errori || []).map(String);
  var cartella = cartellaGiorno(cliente);
  var ora = Utilities.formatDate(new Date(), 'Europe/Rome', 'dd/MM/yyyy HH:mm');
  var righe = elenco.slice(0, 100).map(function (f) { return ' - ' + f; });
  if (elenco.length > 100) righe.push(' ...e altri ' + (elenco.length - 100) + ' file');
  var testo = 'Cliente: ' + cliente + '\nData: ' + ora +
    '\nFile ricevuti: ' + elenco.length + '\n\n' + righe.join('\n') +
    '\n\nCartella su Drive: ' + cartella.getUrl();
  if (errori.length) testo += '\n\nFile NON arrivati:\n' + errori.map(function (f) { return ' - ' + f; }).join('\n');
  MailApp.sendEmail({
    to: EMAIL_NOTIFICHE,
    subject: 'MT Client: ' + cliente + ' ha inviato ' + elenco.length + ' file',
    body: testo
  });
  return { ok: true };
}

// Si esegue una volta sola per dare i permessi
function autorizza() {
  DriveApp.getFolderById(CARTELLA_ID).getName();
  UrlFetchApp.fetch('https://www.google.com');
  MailApp.getRemainingDailyQuota();
}
