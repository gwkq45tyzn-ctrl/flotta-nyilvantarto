# iMile Management – Flotta + Depó véglegesítési dosszié (2026-12-07)

**Állapot: ellenőrzött fejlesztői jelölt, éles production NO-GO.**
Ez a dosszié az eredeti Flotta + Depó *szűkített* fejlesztői kiadását készíti elő.
A teljes S1–S12 V1 nem kész; az OFD, In-Hub, Excel, Attendance, PWA és fotók halasztva.

## 1. Ellenőrzött GitHub kiindulási pont

- Legutolsó kód-jelölt: Draft [#395](https://github.com/gwkq45tyzn-ctrl/flotta-nyilvantarto/pull/395)
  HEAD **c676a3d23039ece405a362ec7d9929b25a26fe87**, a #394 P0 aláíró-regiszter input-csere javításra építve.
- A #394-en **9/9 GitHub Actions workflow SUCCESS**, és az integrált
  [44262552951](https://github.com/gwkq45tyzn-ctrl/flotta-nyilvantarto/actions/runs/44262552951) futás **5/5 job SUCCESS**.
- A #395-ön **3/3 workflow SUCCESS** és az integrált
  [44262825363](https://github.com/gwkq45tyzn-ctrl/flotta-nyilvantarto/actions/runs/44262825363) futás **5/5 job SUCCESS**.
- Bizonyított szintetikus tesztek: eredeti teljes Flotta Chromium, két hitelesített
  Flotta/Depó böngésző, Firebase Rules pozitív/negatív, gazdag 440 rekordos
  rollback, forrás/mentés paritás, privát UTF-8/duplikált azonosító tiltás,
  aláíró-visszavonás, sérült SDK hibaüzenetek redaktálása.
- **Nem** bizonyított: tényleges live UID/IAM, telepített Apps Script és
  valódi független ellenőrző-telepítés. A fejlesztői QA artifact
  nem egy élesíthető, hitelesített production web csomag.

**A main integráció még NINCS kész:** 2026-12-07 GitHub compare szerint a
jelölt a main-hez képest 1153 committal előrébb és 5 committal mögötte.
A compare 300 fájlra korlátozta a megjelenítést; ezért nem szabad a sok
egymásra épülő Draft PR-t automatikusan main-re merge-elni. Az öt eltérő
main commit összevezetése, branch-diff ellenőrzés és új exact-SHA QA kötelező.

## 2. Valós Google Sheet read-only megfigyelése, 2026-12-07

A jogosult csatlakoztatott Flotta Sheet rejtett _APP_STATE A2:C2 celláinak
két külön egymás utáni kiolvasása azonos revíziót, rögzítési tokent és
teljes JSON-t adott. A Drive metadata szerint az utolsó fájlmódosítás 2026-11-17.

| Struktúra | Darab |
| --- | ---: |
| Futár | 12 |
| Jármű | 14 |
| Tankolókártya | 14 |
| Kapcsolat | 5 |
| Aktív futár hiányzó jóváhagyott kapacitással | 6 |
| Bizonytalan futárstátusz | 3 |

A személyes Library privát ZIP mentésében korábban ellenőrzött 5/5 CRC,
két eredeti A2:C2 forrásmentés és byte-exact C2, manifest és rich
négytömbös paritás. A privát tulajdonosi döntéssablon **NINCS kitöltve**:
a hat kapacitás és a három bizonytalan státusz egyike sem jóváhagyott.
A stabil Google-readback nem bizonyítja az Apps Script írók hiányát,
pending/offline Flotta szerkesztések hiányát vagy az élő forrás kizárólagosságát.

A privát ZIP/JSON, valódi forráshash, DA/rendszám/telefon és titok nem
kerülhet GitHubra vagy CI-ba.

## 3. Valódi release STOP tételek

| Ellenőrizendő tény | Státusz | Felelős |
| --- | --- | --- |
| 6 aktív futár kapacitása | STOP | tulajdonos |
| 3 bizonytalan futárstátusz | STOP | tulajdonos |
| Eredeti Flotta pending/offline írásainak egyeztetése | STOP | jogosult Google-operátor |
| Deployed Apps Script projekt/webapp/verzió/trigger/adatíró leltár | STOP | jogosult Google-operátor |
| Egyetlen engedélyezett belső Firebase Auth UID, élő IAM, Rules | STOP | jogosult Firebase-operátor |
| Független root-signed verifier/checkpoint/deployment jogosultság és monotonic recovery | P0 STOP | jogosult security-operátor |
| Független helyreállítható aktuális privát backup és restore drill | STOP | jogosult tulajdonos |
| Tankolókártyák jelenleg read-only archívuma, eredeti CRUD-paritás | NYITOTT | tulajdonosi mező-/UID-policy után fejlesztés |
| Main-integráció, pontos release artifact + Rules ujjlenyomat | NYITOTT | fejlesztés/release operátor |
| S1–S12 teljes V1 és halasztott riportok | NEM A SZŰKÍTETT SCOPE | külön későbbi projektcél |

**Kritikus:** privilegizált Firestore Admin SDK író visszaállíthat
adatbázis-only highwater állapotot. Az új conditional signed checkpoint
csak akkor véd, ha az aláíró gyökér, végrehajtható ellenőrző, checkpoint,
deploy/config és recovery külön tulajdonosi jogosultsági határon van az importőrtől.
Az emulátoros teszt ezt a valódi elkülönítést nem bizonyította.

## 4. Egyetlen AI – új policy-javaslat, nem hamis független audit

A felhasználó 2026-12-07-én közölte: **a ChatGPT-n kívül nincs más AI**.
Ez a korábbi #83 Grok + ChatGPT független audit-modell módosítását
igényelheti, de egyetlen AI **nem állíthatja**, hogy két független
auditor véleményét kiadta. A teljes #83 automatikusan nem írható felül.

Javasolt **csak Flotta + Depó** külön döntési folyamat:

1. ChatGPT elvégzi a kód/CI/eredeti artifact/Rules/migráció
   exact-SHA, negatív és pozitív műszaki ellenőrzést.
2. Tulajdonos **külön kifejezetten elfogadja** az új policy-t,
   miszerint a második AI felülvizsgálata helyett a saját,
   dokumentált üzemi elfogadási vizsgálata szükséges.
   A policy-elfogadás **nem production GO**.
3. Jogosult Google/Firebase-admin igazolja az összes fenti
   élő IAM, Apps Script, hiteles forrás és backup/antirollback tényt.
4. Tulajdonos az exact végleges SHA, artifact/Rules,
   visszaállítási terv megismerése UTÁN második,
   külön, explicit production GO-t adhat. Jogosult
   operátor csak ezután telepíthet.
5. A teljes S1–S12 V1 továbbra külön teljesítés; ez a
   szűkített release nem tehető meg teljes V1 GO-nak.

Az új strukturált **docs/IMILE_CORE_OWNER_RELEASE_EVIDENCE_2026-12-07.json**
és az azt ellenőrző helyi
**tools/v1-core-owner-release-evidence.mjs** csak redaktált,
nem-hitelesítő, alapból BLOKKOLT dosszié. Nem ad tulajdonosi
azonosságot, merge- vagy production-engedélyt. A JSON kézzel
true-ra írása soha nem elegendő.

## 5. Helyes zárási sorrend

1. A tulajdonos a privát offline státusz+kapacitás segédben
   egyenként eldönti a 6 + 3 rekordot; a lementett candidate/plan
   az 5-fájlos read-only transition ellenőrzésen átmegy.
2. Olvasási jogosultsággal leltározzák a régi Apps Script
   írókat és lezárják/összehangolják a függő régi módosításokat;
   semmit nem kapcsolunk le külön engedély nélkül.
3. Igazolják az egyetlen Auth UID, IAM, deployed Rules,
   független root/checkpoint, éles antirollback és a free-tier kereteket.
4. Elkülönített, engedélyezett helyen privát backup/restore próba;
   original Flotta funkció- és rich adatmegőrzés.
5. A main öt eltérő commitjának összevezetése, frozen HEAD,
   ugyanazon teljes exact-SHA GitHub CI, browser, Rules,
   rich 440 rollback és artifact-fingerprint.
6. Tulajdonos külön új auditpolicy-elfogadás, később külön
   konkrét artifact/SHA production release GO. Egyik sem
   feltételezhető automatikusan.

**Ma: erős fejlesztői QA, de élesítés és main merge jelenleg NO-GO.**
