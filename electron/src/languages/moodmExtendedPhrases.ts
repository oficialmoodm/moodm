import type { SupportedAppLocale } from "./moodmDictionary";

export type TargetLocale = Exclude<SupportedAppLocale, "es">;
export type PhraseRow = Record<TargetLocale, string>;

/**
 * Extended full-application phrase table (Spanish -> EN, PT, IT, FR, DE, KO, JA)
 * covering every Moodm view: Home, Lyrics, Statistics, Activity, Library, Playlists,
 * Replay, Pulse, Profile, Social, Artist Profile, Notifications, Settings & Dock.
 */
export const EXTENDED_UI_PHRASES: Record<string, PhraseRow> = {
  // ── Home & Dashboard ─────────────────────────────────────────────────────
  "MONITOR ACTIVO · AHORA ESCUCHANDO": {
    en: "LIVE MONITOR · NOW PLAYING", pt: "MONITOR ATIVO · OUVINDO AGORA", it: "MONITOR ATTIVO · IN RIPRODUZIONE",
    fr: "MONITEUR ACTIF · EN LECTURE", de: "LIVE-MONITOR · LÄUFT GERADE", ko: "실시간 모니터 · 지금 재생 중", ja: "ライブモニター · 再生中",
  },
  "Entrar a Letras Inmersivas →": {
    en: "Enter Immersive Lyrics →", pt: "Entrar em Letras Imersivas →", it: "Apri Testi Immersivi →",
    fr: "Ouvrir Paroles Immersives →", de: "Immersive Songtexte öffnen →", ko: "몰입형 가사 열기 →", ja: "没入型歌詞を開く →",
  },
  "Tu música, con contexto.": {
    en: "Your music, with context.", pt: "Sua música, com contexto.", it: "La tua musica, con contesto.",
    fr: "Votre musique, avec du contexte.", de: "Deine Musik, mit Kontext.", ko: "맥락이 있는 당신의 음악.", ja: "文脈とともに楽しむ、あなたの音楽。",
  },
  "ACTIVIDAD · ESCUCHA ACTIVA": {
    en: "ACTIVITY · ACTIVE LISTENING", pt: "ATIVIDADE · ESCUTA ATIVA", it: "ATTIVITÀ · ASCOLTO ATTIVO",
    fr: "ACTIVITÉ · ÉCOUTE ACTIVE", de: "AKTIVITÄT · AKTIVES HÖREN", ko: "활동 · 실시간 청취", ja: "アクティビティ · 再生状況",
  },
  "Analítica completa →": {
    en: "Full analytics →", pt: "Análise completa →", it: "Analisi completa →",
    fr: "Analytique complète →", de: "Vollständige Analyse →", ko: "전체 분석 →", ja: "詳細な分析 →",
  },
  "ESCUCHADO RECIENTEMENTE": {
    en: "RECENTLY PLAYED", pt: "OUVIDO RECENTEMENTE", it: "ASCOLTATI DI RECENTE",
    fr: "ÉCOUTÉS RÉCEMMENT", de: "ZULETZT GEHÖRT", ko: "최근 재생한 곡", ja: "最近再生した曲",
  },
  "Historial →": {
    en: "History →", pt: "Histórico →", it: "Cronologia →",
    fr: "Historique →", de: "Verlauf →", ko: "기록 →", ja: "履歴 →",
  },
  "Escucha semanal (dom–sáb)": {
    en: "Weekly listening (Sun–Sat)", pt: "Escuta semanal (dom–sáb)", it: "Ascolto settimanale (dom–sab)",
    fr: "Écoute hebdomadaire (dim–sam)", de: "Wöchentliches Hören (So–Sa)", ko: "주간 청취 (일–토)", ja: "週間リスニング (日〜土)",
  },
  "ESPECTRO HORARIO & HÁBITOS": {
    en: "HOURLY SPECTRUM & HABITS", pt: "ESPECTRO HORÁRIO & HÁBITOS", it: "SPETTRO ORARIO & ABITUDINI",
    fr: "SPECTRE HORAIRE & HABITUDES", de: "STUNDENSPEKTRUM & GEWOHNHEITEN", ko: "시간대별 스펙트럼 & 습관", ja: "時間帯スペクトルと習慣",
  },
  "Ver espectro →": {
    en: "View spectrum →", pt: "Ver espectro →", it: "Vedi spettro →",
    fr: "Voir le spectre →", de: "Spektrum ansehen →", ko: "스펙트럼 보기 →", ja: "スペクトルを見る →",
  },
  "Franja Dominante": {
    en: "Peak Slot", pt: "Faixa Dominante", it: "Fascia Dominante",
    fr: "Créneau Dominant", de: "Spitzenzeit", ko: "주요 시간대", ja: "ピーク時間帯",
  },
  "Día Pico": {
    en: "Peak Day", pt: "Dia de Pico", it: "Giorno di Picco",
    fr: "Jour de Pic", de: "Spitzentag", ko: "최다 청취일", ja: "ピーク曜日",
  },
  "Media Diaria": {
    en: "Daily Average", pt: "Média Diária", it: "Media Giornaliera",
    fr: "Moyenne Quotidienne", de: "Tagesdurchschnitt", ko: "일일 평균", ja: "1日平均",
  },
  "Consistencia": {
    en: "Consistency", pt: "Consistência", it: "Costanza",
    fr: "Régularité", de: "Beständigkeit", ko: "꾸준함", ja: "継続性",
  },
  "ARTISTAS EN ROTACIÓN · 7 DÍAS": {
    en: "ARTISTS IN ROTATION · 7 DAYS", pt: "ARTISTAS EM ROTAÇÃO · 7 DIAS", it: "ARTISTI IN ROTAZIONE · 7 GIORNI",
    fr: "ARTISTES EN ROTATION · 7 JOURS", de: "KÜNSTLER IN ROTATION · 7 TAGE", ko: "최근 7일 자주 들은 아티스트", ja: "ローテーション中のアーティスト · 7日間",
  },
  "Ver perfil →": {
    en: "View profile →", pt: "Ver perfil →", it: "Vedi profilo →",
    fr: "Voir le profil →", de: "Profil ansehen →", ko: "프로필 보기 →", ja: "プロフィールを見る →",
  },
  "ÁLBUMES EN ALTA ROTACIÓN": {
    en: "ALBUMS IN HEAVY ROTATION", pt: "ÁLBUNS EM ALTA ROTAÇÃO", it: "ALBUM IN ALTA ROTAZIONE",
    fr: "ALBUMS EN FORTE ROTATION", de: "ALBEN IN DAUERROTATION", ko: "자주 재생한 앨범", ja: "ヘビーローテーションのアルバム",
  },
  "Ver álbumes →": {
    en: "View albums →", pt: "Ver álbuns →", it: "Vedi album →",
    fr: "Voir les albums →", de: "Alben ansehen →", ko: "앨범 보기 →", ja: "アルバムを見る →",
  },
  "Los álbumes más escuchados aparecerán automáticamente.": {
    en: "Your most-played albums will appear automatically.", pt: "Seus álbuns mais ouvidos aparecerão automaticamente.",
    it: "Gli album più ascoltati appariranno automaticamente.", fr: "Vos albums les plus écoutés apparaîtront automatiquement.",
    de: "Deine meistgehörten Alben erscheinen automatisch.", ko: "가장 많이 들은 앨범이 자동으로 표시됩니다.", ja: "よく聴くアルバムが自動的に表示されます。",
  },
  "PISTAS MÁS REPETIDAS DE LA SEMANA": {
    en: "MOST REPLAYED TRACKS THIS WEEK", pt: "FAIXAS MAIS REPETIDAS DA SEMANA", it: "BRANI PIÙ RIPETUTI DELLA SETTIMANA",
    fr: "TITRES LES PLUS ÉCOUTÉS DE LA SEMAINE", de: "MEISTGEHÖRTE TITEL DER WOCHE", ko: "이번 주 최다 재생 트랙", ja: "今週よく聴いた曲",
  },
  "Ver historial →": {
    en: "View history →", pt: "Ver histórico →", it: "Vedi cronologia →",
    fr: "Voir l'historique →", de: "Verlauf ansehen →", ko: "기록 보기 →", ja: "履歴を見る →",
  },
  "Tus pistas principales aparecerán aquí.": {
    en: "Your top tracks will appear here.", pt: "Suas principais faixas aparecerão aqui.", it: "I tuoi brani principali appariranno qui.",
    fr: "Vos titres principaux apparaîtront ici.", de: "Deine Top-Titel erscheinen hier.", ko: "주요 트랙이 여기에 표시됩니다.", ja: "よく聴く曲がここに表示されます。",
  },
  "Todavía no hay escuchas completadas registradas.": {
    en: "No completed listens recorded yet.", pt: "Ainda não há escutas concluídas registradas.", it: "Nessun ascolto completato registrato.",
    fr: "Aucune écoute complète enregistrée pour le moment.", de: "Noch keine abgeschlossenen Wiedergaben erfasst.", ko: "아직 완료된 청취 기록이 없습니다.", ja: "まだ再生履歴が記録されていません。",
  },

  // ── Lyrics View & Controls ───────────────────────────────────────────────
  "Idiomas & Lectura": {
    en: "Languages & Reading", pt: "Idiomas e Leitura", it: "Lingue e Lettura",
    fr: "Langues et Lecture", de: "Sprachen & Lesen", ko: "언어 및 읽기", ja: "言語と表示",
  },
  "Motor Apple Music 60 FPS": {
    en: "Apple Music 60 FPS Engine", pt: "Motor Apple Music 60 FPS", it: "Motore Apple Music 60 FPS",
    fr: "Moteur Apple Music 60 FPS", de: "Apple Music 60-FPS-Engine", ko: "Apple Music 60 FPS 엔진", ja: "Apple Music 60 FPS エンジン",
  },
  "Velocidad": {
    en: "Speed", pt: "Velocidade", it: "Velocità", fr: "Vitesse", de: "Geschwindigkeit", ko: "속도", ja: "再生速度",
  },
  "Modo de lectura": {
    en: "Reading mode", pt: "Modo de leitura", it: "Modalità lettura",
    fr: "Mode de lecture", de: "Lesemodus", ko: "읽기 모드", ja: "表示モード",
  },
  "Pronunciación fonética": {
    en: "Phonetic pronunciation", pt: "Pronúncia fonética", it: "Pronuncia fonetica",
    fr: "Prononciation phonétique", de: "Phonetische Aussprache", ko: "발음 표기", ja: "発音ガイド",
  },
  "Animación & Visual": {
    en: "Animation & Visuals", pt: "Animação e Visual", it: "Animazione e Grafica",
    fr: "Animation et Visuel", de: "Animation & Optik", ko: "애니메이션 및 비주얼", ja: "アニメーションとビジュアル",
  },
  "Transición": {
    en: "Transition", pt: "Transição", it: "Transizione", fr: "Transition", de: "Übergang", ko: "전환 효과", ja: "トランジション",
  },
  "Deslizamiento": {
    en: "Slide", pt: "Deslizamento", it: "Scorrimento", fr: "Glissement", de: "Gleiten", ko: "슬라이드", ja: "スライド",
  },
  "Fundido": {
    en: "Fade", pt: "Esmaecer", it: "Dissolvenza", fr: "Fondu", de: "Überblenden", ko: "페이드", ja: "フェード",
  },
  "Enfoque": {
    en: "Focus", pt: "Foco", it: "Messa a fuoco", fr: "Mise au point", de: "Fokus", ko: "포커스", ja: "フォーカス",
  },
  "Sin animación": {
    en: "No animation", pt: "Sem animação", it: "Nessuna animazione", fr: "Sans animation", de: "Keine Animation", ko: "애니메이션 없음", ja: "アニメーションなし",
  },
  "Desenfoque de profundidad": {
    en: "Depth blur", pt: "Desfoque de profundidade", it: "Sfocatura di profondità",
    fr: "Flou de profondeur", de: "Tiefenunschärfe", ko: "깊이 블러", ja: "奥行きブラー",
  },
  "A la par de la voz": {
    en: "Vocal beat sync", pt: "Sincronia com a voz", it: "Sincronia vocale",
    fr: "Synchronisation vocale", de: "Gesangssynchronisation", ko: "보컬 동기화", ja: "ボーカル同期",
  },
  "Acotar voz (±120 ms)": {
    en: "Clamp vocal (±120 ms)", pt: "Limitar voz (±120 ms)", it: "Limita voce (±120 ms)",
    fr: "Borner la voix (±120 ms)", de: "Gesang begrenzen (±120 ms)", ko: "보컬 보정 (±120 ms)", ja: "ボーカル補正 (±120 ms)",
  },
  "Comienza a reproducir": {
    en: "Start playing", pt: "Comece a reproduzir", it: "Inizia a riprodurre",
    fr: "Lancez la lecture", de: "Wiedergabe starten", ko: "재생 시작하기", ja: "再生を開始",
  },
  "Buscando letra…": {
    en: "Searching lyrics…", pt: "Buscando letra…", it: "Ricerca testo…",
    fr: "Recherche des paroles…", de: "Songtext wird gesucht…", ko: "가사 검색 중…", ja: "歌詞を検索中…",
  },
  "LETRA DE CATÁLOGO · TEXTO COMPLETO": {
    en: "CATALOG LYRICS · FULL TEXT", pt: "LETRA DE CATÁLOGO · TEXTO COMPLETO", it: "TESTO DI CATALOGO · TESTO COMPLETO",
    fr: "PAROLES DU CATALOGUE · TEXTE COMPLET", de: "KATALOG-SONGTEXT · VOLLTEXT", ko: "카탈로그 가사 · 전체 텍스트", ja: "カタログ歌詞 · 全文",
  },
  "Ver letra": {
    en: "View lyrics", pt: "Ver letra", it: "Vedi testo", fr: "Voir les paroles", de: "Songtext ansehen", ko: "가사 보기", ja: "歌詞を見る",
  },
  "Ver letra completa": {
    en: "View full lyrics", pt: "Ver letra completa", it: "Vedi testo completo", fr: "Voir les paroles complètes", de: "Vollständigen Songtext ansehen", ko: "전체 가사 보기", ja: "歌詞をすべて見る",
  },

  // ── Statistics & Activity ────────────────────────────────────────────────
  "Excluida de estadísticas": {
    en: "Excluded from stats", pt: "Excluída das estatísticas", it: "Escluso dalle statistiche",
    fr: "Exclu des statistiques", de: "Von Statistiken ausgeschlossen", ko: "통계에서 제외됨", ja: "統計から除外",
  },
  "Todas las atmósferas": {
    en: "All atmospheres", pt: "Todas as atmosferas", it: "Tutte le atmosfere",
    fr: "Toutes les ambiances", de: "Alle Atmosphären", ko: "모든 분위기", ja: "すべてのムード",
  },
  "Tu música a través del tiempo": {
    en: "Your music over time", pt: "Sua música ao longo do tempo", it: "La tua musica nel tempo",
    fr: "Votre musique au fil du temps", de: "Deine Musik im Zeitverlauf", ko: "시간에 따른 당신의 음악", ja: "時間とともにたどる音楽",
  },
  "Estadísticas de Escucha": {
    en: "Listening Statistics", pt: "Estatísticas de Escuta", it: "Statistiche di Ascolto",
    fr: "Statistiques d'Écoute", de: "Hörstatistiken", ko: "청취 통계", ja: "リスニング統計",
  },
  "PISTAS ÚNICAS": {
    en: "UNIQUE TRACKS", pt: "FAIXAS ÚNICAS", it: "BRANI UNICI", fr: "TITRES UNIQUES", de: "EINZIGARTIGE TITEL", ko: "고유 트랙", ja: "ユニーク曲数",
  },
  "Rotación activa": {
    en: "Active rotation", pt: "Rotação ativa", it: "Rotazione attiva", fr: "Rotation active", de: "Aktive Rotation", ko: "활성 로테이션", ja: "アクティブ再生",
  },
  "ARTISTAS": {
    en: "ARTISTS", pt: "ARTISTAS", it: "ARTISTI", fr: "ARTISTES", de: "KÜNSTLER", ko: "아티스트", ja: "アーティスト",
  },
  "En este periodo": {
    en: "In this period", pt: "Neste período", it: "In questo periodo", fr: "Sur cette période", de: "In diesem Zeitraum", ko: "이 기간 동안", ja: "この期間",
  },
  "ÁLBUMES": {
    en: "ALBUMS", pt: "ÁLBUNS", it: "ALBUM", fr: "ALBUMS", de: "ALBEN", ko: "앨범", ja: "アルバム",
  },
  "Explorados": {
    en: "Explored", pt: "Explorados", it: "Esplorati", fr: "Explorés", de: "Entdeckt", ko: "탐색함", ja: "探索済み",
  },
  "FIDELIDAD DE SESIÓN": {
    en: "SESSION FIDELITY", pt: "FIDELIDADE DE SESSÃO", it: "FEDELTÀ DI SESSIONE", fr: "FIDÉLITÉ DES SESSIONS", de: "SITZUNGSTREUE", ko: "세션 완청률", ja: "セッション完了率",
  },
  "Barras": {
    en: "Bars", pt: "Barras", it: "Barre", fr: "Barres", de: "Balken", ko: "막대", ja: "棒グラフ",
  },
  "Tendencia": {
    en: "Trend", pt: "Tendência", it: "Andamento", fr: "Tendance", de: "Trend", ko: "추세", ja: "推移",
  },
  "Tu ritmo · 24 horas": {
    en: "Your rhythm · 24 hours", pt: "Seu ritmo · 24 horas", it: "Il tuo ritmo · 24 ore",
    fr: "Votre rythme · 24 heures", de: "Dein Rhythmus · 24 Stunden", ko: "당신의 리듬 · 24시간", ja: "24時間のリズム",
  },
  "Distribución por hora del día": {
    en: "Distribution by hour of day", pt: "Distribuição por hora do dia", it: "Distribuzione per ora del giorno",
    fr: "Répartition par heure de la journée", de: "Verteilung nach Tageszeit", ko: "시간대별 분포", ja: "時間帯別の分布",
  },
  "DOMINANCIA DE ARTISTAS & CUOTA DE TIEMPO": {
    en: "ARTIST DOMINANCE & TIME SHARE", pt: "DOMINÂNCIA DE ARTISTAS & TEMPO", it: "DOMINANZA ARTISTI & QUOTA TEMPO",
    fr: "DOMINANCE DES ARTISTES & PART DE TEMPS", de: "KÜNSTLER-DOMINANZ & ZEITANTEIL", ko: "아티스트 비중 및 청취 점유율", ja: "アーティスト別シェアと時間",
  },
  "Catálogo →": {
    en: "Catalog →", pt: "Catálogo →", it: "Catalogo →", fr: "Catalogue →", de: "Katalog →", ko: "카탈로그 →", ja: "カタログ →",
  },
  "Aún no hay escuchas registradas en este periodo.": {
    en: "No listens recorded in this period yet.", pt: "Nenhuma escuta registrada neste período ainda.",
    it: "Nessun ascolto registrato in questo periodo.", fr: "Aucune écoute enregistrée sur cette période.",
    de: "In diesem Zeitraum wurden noch keine Wiedergaben erfasst.", ko: "이 기간에 기록된 청취가 아직 없습니다.", ja: "この期間の再生記録はまだありません。",
  },
  "INTENSIDAD POR DÍA DE LA SEMANA & ÁLBUMES": {
    en: "WEEKDAY INTENSITY & ALBUMS", pt: "INTENSIDADE POR DIA DA SEMANA & ÁLBUNS", it: "INTENSITÀ SETTIMANALE & ALBUM",
    fr: "INTENSITÉ PAR JOUR & ALBUMS", de: "WOCHENTAGSINTENSITÄT & ALBEN", ko: "요일별 청취 강도 & 앨범", ja: "曜日別の再生強度とアルバム",
  },
  "ÁLBUMES LÍDERES DEL PERIODO": {
    en: "TOP ALBUMS OF THE PERIOD", pt: "ÁLBUNS LÍDERES DO PERÍODO", it: "ALBUM PRINCIPALI DEL PERIODO",
    fr: "ALBUMS PHARES DE LA PÉRIODE", de: "TOP-ALBEN DES ZEITRAUMS", ko: "기간 내 인기 앨범", ja: "期間内のトップアルバム",
  },

  // ── Settings & Privacy & Notifications ───────────────────────────────────
  "CENTRO DE CONTROL · MOODM": {
    en: "CONTROL CENTER · MOODM", pt: "CENTRAL DE CONTROLE · MOODM", it: "CENTRO DI CONTROLLO · MOODM",
    fr: "CENTRE DE CONTRÔLE · MOODM", de: "KONTROLLZENTRUM · MOODM", ko: "제어 센터 · MOODM", ja: "コントロールセンター · MOODM",
  },
  "No hay secciones con ese nombre.": {
    en: "No sections match that name.", pt: "Nenhuma seção com esse nome.", it: "Nessuna sezione con questo nome.",
    fr: "Aucune section ne porte ce nom.", de: "Keine Bereiche mit diesem Namen.", ko: "해당 이름의 항목이 없습니다.", ja: "一致する項目はありません。",
  },
  "Privacidad de la cuenta": {
    en: "Account Privacy", pt: "Privacidade da conta", it: "Privacy dell'account",
    fr: "Confidentialité du compte", de: "Kontodatenschutz", ko: "계정 개인정보", ja: "アカウントのプライバシー",
  },
  "Privacidad y seguridad": {
    en: "Privacy & Security", pt: "Privacidade e segurança", it: "Privacy e sicurezza",
    fr: "Confidentialité et sécurité", de: "Datenschutz & Sicherheit", ko: "개인정보 및 보안", ja: "プライバシーとセキュリティ",
  },
  "Seguridad MESH": {
    en: "MESH Security", pt: "Segurança MESH", it: "Sicurezza MESH",
    fr: "Sécurité MESH", de: "MESH-Sicherheit", ko: "MESH 보안", ja: "MESH セキュリティ",
  },
  "Biblioteca y Datos": {
    en: "Library & Data", pt: "Biblioteca e Dados", it: "Libreria e Dati",
    fr: "Bibliothèque et Données", de: "Mediathek & Daten", ko: "보관함 및 데이터", ja: "ライブラリとデータ",
  },
  "Caché": {
    en: "Cache", pt: "Cache", it: "Cache", fr: "Cache", de: "Cache", ko: "캐시", ja: "キャッシュ",
  },
  "Paleta automática por portada": {
    en: "Automatic cover palette", pt: "Paleta automática pela capa", it: "Palette automatica da copertina",
    fr: "Palette automatique par pochette", de: "Automatische Cover-Farbpalette", ko: "앨범 커버 자동 팔레트", ja: "ジャケット自動カラーパレット",
  },
  "Activada (Automática)": {
    en: "Enabled (Automatic)", pt: "Ativada (Automática)", it: "Attiva (Automatica)",
    fr: "Activée (Automatique)", de: "Aktiviert (Automatisch)", ko: "활성화됨 (자동)", ja: "オン（自動）",
  },
  "Desactivada": {
    en: "Disabled", pt: "Desativada", it: "Disattivata", fr: "Désactivée", de: "Deaktiviert", ko: "비활성화됨", ja: "オフ",
  },
  "Iluminación ambiental reactiva": {
    en: "Reactive ambient lighting", pt: "Iluminação ambiente reativa", it: "Illuminazione ambientale reattiva",
    fr: "Éclairage ambiant réactif", de: "Reaktive Umgebungsbeleuchtung", ko: "반응형 앰비언트 조명", ja: "リアクティブ環境光",
  },
  "Personalización visual en Letras": {
    en: "Lyrics visual customization", pt: "Personalização visual em Letras", it: "Personalizzazione visiva dei Testi",
    fr: "Personnalisation visuelle des Paroles", de: "Visuelle Anpassung der Songtexte", ko: "가사 화면 시각 맞춤설정", ja: "歌詞のビジュアル設定",
  },
  "Pantalla · Motores de fondo en vivo": {
    en: "Display · Live background engines", pt: "Tela · Motores de fundo ao vivo", it: "Schermo · Motori sfondo live",
    fr: "Affichage · Moteurs d'arrière-plan", de: "Anzeige · Live-Hintergrund-Engines", ko: "화면 · 라이브 배경 엔진", ja: "表示 · ライブ背景エンジン",
  },
  "Escala y fluidez": {
    en: "Scale & fluidity", pt: "Escala e fluidez", it: "Scala e fluidità", fr: "Échelle et fluidité", de: "Skalierung & Laufruhe", ko: "크기 및 부드러움", ja: "スケールと滑らかさ",
  },
  "Saturación": {
    en: "Saturation", pt: "Saturação", it: "Saturazione", fr: "Saturation", de: "Sättigung", ko: "채도", ja: "彩度",
  },
  "Tu paleta": {
    en: "Your palette", pt: "Sua paleta", it: "La tua palette", fr: "Votre palette", de: "Deine Palette", ko: "내 팔레트", ja: "カラーパレット",
  },
  "Avisos": {
    en: "Alerts", pt: "Avisos", it: "Avvisi", fr: "Alertes", de: "Hinweise", ko: "알림", ja: "お知らせ",
  },
  "Centro de notificaciones": {
    en: "Notification center", pt: "Central de notificações", it: "Centro notifiche",
    fr: "Centre de notifications", de: "Benachrichtigungszentrum", ko: "알림 센터", ja: "通知センター",
  },
  "Activar notificaciones en Moodm": {
    en: "Enable Moodm notifications", pt: "Ativar notificações no Moodm", it: "Attiva notifiche in Moodm",
    fr: "Activer les notifications Moodm", de: "Moodm-Benachrichtigungen aktivieren", ko: "Moodm 알림 활성화", ja: "Moodmの通知を有効にする",
  },
  "Notificaciones nativas de Windows": {
    en: "Native Windows notifications", pt: "Notificações nativas do Windows", it: "Notifiche native di Windows",
    fr: "Notifications natives Windows", de: "Native Windows-Benachrichtigungen", ko: "Windows 기본 알림", ja: "Windowsネイティブ通知",
  },
  "Tipos de avisos": {
    en: "Alert types", pt: "Tipos de avisos", it: "Tipi di avvisi", fr: "Types d'alertes", de: "Benachrichtigungstypen", ko: "알림 유형", ja: "通知の種類",
  },
  "Nuevas actualizaciones de Moodm": {
    en: "New Moodm updates", pt: "Novas atualizações do Moodm", it: "Nuovi aggiornamenti di Moodm",
    fr: "Nouvelles mises à jour de Moodm", de: "Neue Moodm-Updates", ko: "새 Moodm 업데이트", ja: "Moodmの新しいアップデート",
  },
  "Hitos, rachas y medallas": {
    en: "Milestones, streaks & medals", pt: "Marcos, sequências e medalhas", it: "Traguardi, serie e medaglie",
    fr: "Jalons, séries et médailles", de: "Meilensteine, Serien & Medaillen", ko: "마일스톤, 연속 기록 및 메달", ja: "マイルストーン・連続記録・メダル",
  },
  "Cambio de canción detectada": {
    en: "Detected track change", pt: "Mudança de faixa detectada", it: "Cambio brano rilevato",
    fr: "Changement de piste détecté", de: "Erkannter Titelwechsel", ko: "감지된 곡 변경", ja: "検出曲の切り替わり",
  },
  "Probar notificaciones ahora": {
    en: "Test notifications now", pt: "Testar notificações agora", it: "Prova notifiche ora",
    fr: "Tester les notifications", de: "Benachrichtigungen testen", ko: "지금 알림 테스트", ja: "今すぐ通知をテスト",
  },
  "Visibilidad de tu perfil": {
    en: "Profile visibility", pt: "Visibilidade do perfil", it: "Visibilità del profilo",
    fr: "Visibilité du profil", de: "Profilsichtbarkeit", ko: "프로필 공개 범위", ja: "プロフィールの公開設定",
  },
  "Qué compartes en tu perfil": {
    en: "What you share on your profile", pt: "O que você compartilha no perfil", it: "Cosa condividi sul profilo",
    fr: "Ce que vous partagez sur votre profil", de: "Was du in deinem Profil teilst", ko: "프로필에 공유할 항목", ja: "プロフィールに共有する項目",
  },
  "Actividad reciente de escucha": {
    en: "Recent listening activity", pt: "Atividade recente de escuta", it: "Attività di ascolto recente",
    fr: "Activité d'écoute récente", de: "Letzte Höraktivität", ko: "최근 청취 활동", ja: "最近の再生アクティビティ",
  },
  "Minutos y estadísticas generales": {
    en: "Minutes & general stats", pt: "Minutos e estatísticas gerais", it: "Minuti e statistiche generali",
    fr: "Minutes et statistiques générales", de: "Minuten & allgemeine Statistiken", ko: "청취 시간 및 일반 통계", ja: "再生時間と統計情報",
  },
  "Artistas y favoritos destacados": {
    en: "Featured artists & favorites", pt: "Artistas e favoritos em destaque", it: "Artisti e preferiti in evidenza",
    fr: "Artistes et favoris en vedette", de: "Ausgewählte Künstler & Favoriten", ko: "주요 아티스트 및 즐겨찾기", ja: "注目のアーティストとお気に入り",
  },
  "Aparecer en el buscador de personas": {
    en: "Appear in people search", pt: "Aparecer na busca de pessoas", it: "Appari nella ricerca persone",
    fr: "Apparaître dans la recherche", de: "In der Personensuche erscheinen", ko: "사용자 검색에 표시", ja: "ユーザー検索に表示",
  },
  "Privacidad local en tu equipo": {
    en: "Local privacy on your device", pt: "Privacidade local no seu dispositivo", it: "Privacy locale sul dispositivo",
    fr: "Confidentialité locale sur votre appareil", de: "Lokaler Datenschutz auf deinem Gerät", ko: "기기 내 로컬 개인정보 보호", ja: "デバイス上のローカルプライバシー",
  },
  "Sin micrófono ni grabación de audio": {
    en: "No microphone or audio recording", pt: "Sem microfone ou gravação de áudio", it: "Nessun microfono o registrazione audio",
    fr: "Aucun microphone ni enregistrement audio", de: "Kein Mikrofon, keine Audioaufnahme", ko: "마이크 사용 및 오디오 녹음 없음", ja: "マイク使用・音声録音なし",
  },
  "Almacenamiento cifrado de sesión": {
    en: "Encrypted session storage", pt: "Armazenamento de sessão criptografado", it: "Archiviazione sessione cifrata",
    fr: "Stockage de session chiffré", de: "Verschlüsselter Sitzungsspeicher", ko: "암호화된 세션 저장소", ja: "暗号化セッション保存",
  },
  "Cerrar otras sesiones": {
    en: "Sign out other sessions", pt: "Encerrar outras sessões", it: "Disconnetti altre sessioni",
    fr: "Déconnecter les autres sessions", de: "Andere Sitzungen abmelden", ko: "다른 세션 로그아웃", ja: "他のセッションをサインアウト",
  },
  "Exportar datos de cuenta": {
    en: "Export account data", pt: "Exportar dados da conta", it: "Esporta dati account",
    fr: "Exporter les données du compte", de: "Kontodaten exportieren", ko: "계정 데이터 내보내기", ja: "アカウントデータをエクスポート",
  },
  "Cambiar contraseña": {
    en: "Change password", pt: "Alterar senha", it: "Cambia password", fr: "Changer le mot de passe", de: "Passwort ändern", ko: "비밀번호 변경", ja: "パスワードを変更",
  },
  "Conectado": {
    en: "Connected", pt: "Conectado", it: "Connesso", fr: "Connecté", de: "Verbunden", ko: "연결됨", ja: "接続済み",
  },
  "Recargar app": {
    en: "Reload app", pt: "Recarregar app", it: "Ricarica app", fr: "Recharger l'app", de: "App neu laden", ko: "앱 새로고침", ja: "アプリを再読み込み",
  },
  "Ver actividad →": {
    en: "View activity →", pt: "Ver atividade →", it: "Vedi attività →", fr: "Voir l'activité →", de: "Aktivität ansehen →", ko: "활동 보기 →", ja: "アクティビティを見る →",
  },

  // ── Playlists, Replay, Pulse & Profile ───────────────────────────────────
  "CONTENIDO DE LA PLAYLIST": {
    en: "PLAYLIST TRACKS", pt: "CONTEÚDO DA PLAYLIST", it: "BRANI DELLA PLAYLIST",
    fr: "CONTENU DE LA PLAYLIST", de: "PLAYLIST-INHALT", ko: "플레이리스트 수록곡", ja: "プレイリストの曲",
  },
  "Generador Pulse": {
    en: "Pulse Generator", pt: "Gerador Pulse", it: "Generatore Pulse", fr: "Générateur Pulse", de: "Pulse-Generator", ko: "Pulse 생성기", ja: "Pulseジェネレーター",
  },
  "Auto-añadir al escuchar": {
    en: "Auto-add while listening", pt: "Auto-adicionar ao ouvir", it: "Aggiungi automaticamente all'ascolto",
    fr: "Ajout auto à l'écoute", de: "Beim Hören automatisch hinzufügen", ko: "감상 시 자동 추가", ja: "再生時に自動追加",
  },
  "TUS COLECCIONES": {
    en: "YOUR COLLECTIONS", pt: "SUAS COLEÇÕES", it: "LE TUE RACCOLTE", fr: "VOS COLLECTIONS", de: "DEINE SAMMLUNGEN", ko: "내 컬렉션", ja: "コレクション",
  },
  "Tu archivo sonoro empieza aquí": {
    en: "Your sonic archive starts here", pt: "Seu arquivo sonoro começa aqui", it: "Il tuo archivio sonoro inizia qui",
    fr: "Votre archive sonore commence ici", de: "Dein Klangarchiv beginnt hier", ko: "당신의 음악 아카이브가 여기서 시작됩니다", ja: "あなたの音楽アーカイブはここから",
  },
  "Orden manual": {
    en: "Manual order", pt: "Ordem manual", it: "Ordine manuale", fr: "Ordre manuel", de: "Manuelle Reihenfolge", ko: "수동 정렬", ja: "手動順",
  },
  "Título (A–Z)": {
    en: "Title (A–Z)", pt: "Título (A–Z)", it: "Titolo (A–Z)", fr: "Titre (A–Z)", de: "Titel (A–Z)", ko: "제목순 (A–Z)", ja: "タイトル順 (A–Z)",
  },
  "Artista (A–Z)": {
    en: "Artist (A–Z)", pt: "Artista (A–Z)", it: "Artista (A–Z)", fr: "Artiste (A–Z)", de: "Künstler (A–Z)", ko: "아티스트순 (A–Z)", ja: "アーティスト順 (A–Z)",
  },
  "Duración": {
    en: "Duration", pt: "Duração", it: "Durata", fr: "Durée", de: "Dauer", ko: "재생 시간", ja: "再生時間",
  },
  "Añadir canción actual +": {
    en: "Add current song +", pt: "Adicionar música atual +", it: "Aggiungi brano attuale +",
    fr: "Ajouter le titre actuel +", de: "Aktuellen Titel hinzufügen +", ko: "현재 곡 추가 +", ja: "再生中の曲を追加 +",
  },
  "AÑADIR DESDE TU HISTORIAL RECIENTE": {
    en: "ADD FROM RECENT HISTORY", pt: "ADICIONAR DO HISTÓRICO RECENTE", it: "AGGIUNGI DALLA CRONOLOGIA RECENTE",
    fr: "AJOUTER DEPUIS L'HISTORIQUE RÉCENT", de: "AUS DEM VERLAUF HINZUFÜGEN", ko: "최근 기록에서 추가", ja: "最近の履歴から追加",
  },
  "Ver tu Replay": {
    en: "View your Replay", pt: "Ver seu Replay", it: "Vedi il tuo Replay", fr: "Voir votre Replay", de: "Dein Replay ansehen", ko: "내 Replay 보기", ja: "Replayを見る",
  },
  "Póster": {
    en: "Poster", pt: "Pôster", it: "Poster", fr: "Affiche", de: "Poster", ko: "포스터", ja: "ポスター",
  },
  "Ver tu Película Replay": {
    en: "Watch Replay Movie", pt: "Ver Filme Replay", it: "Guarda Film Replay", fr: "Voir le Film Replay", de: "Replay-Film ansehen", ko: "Replay 무비 보기", ja: "Replayムービーを見る",
  },
  "Logros": {
    en: "Achievements", pt: "Conquistas", it: "Obiettivi", fr: "Succès", de: "Erfolge", ko: "업적", ja: "実績",
  },
  "Minutos escuchados": {
    en: "Minutes listened", pt: "Minutos ouvidos", it: "Minuti ascoltati", fr: "Minutes écoutées", de: "Gehörte Minuten", ko: "청취 시간(분)", ja: "再生時間(分)",
  },
  "Artistas escuchados": {
    en: "Artists listened", pt: "Artistas ouvidos", it: "Artisti ascoltati", fr: "Artistes écoutés", de: "Gehörte Künstler", ko: "청취한 아티스트", ja: "聴いたアーティスト",
  },
  "Canciones únicas": {
    en: "Unique songs", pt: "Músicas únicas", it: "Brani unici", fr: "Titres uniques", de: "Einzigartige Titel", ko: "고유 곡 수", ja: "ユニーク曲数",
  },
  "Pulso y horario": {
    en: "Pulse & schedule", pt: "Pulso e horário", it: "Ritmo e fascia oraria", fr: "Rythme et horaires", de: "Puls & Zeiten", ko: "리듬 및 시간대", ja: "リズムと時間帯",
  },
  "Tu playlist de Replay": {
    en: "Your Replay playlist", pt: "Sua playlist de Replay", it: "La tua playlist Replay", fr: "Votre playlist Replay", de: "Deine Replay-Playlist", ko: "내 Replay 플레이리스트", ja: "Replayプレイリスト",
  },
  "Auto-actualizar al escuchar": {
    en: "Auto-update while listening", pt: "Auto-atualizar ao ouvir", it: "Aggiorna automaticamente", fr: "Mise à jour auto à l'écoute", de: "Automatisch aktualisieren", ko: "청취 시 자동 업데이트", ja: "再生時に自動更新",
  },
  "Cadencia de escucha": {
    en: "Listening cadence", pt: "Cadência de escuta", it: "Cadenza di ascolto", fr: "Cadence d'écoute", de: "Hörrhythmus", ko: "청취 리듬", ja: "リスニング傾向",
  },
  "Géneros & Paleta": {
    en: "Genres & Palette", pt: "Gêneros e Paleta", it: "Generi e Palette", fr: "Genres et Palette", de: "Genres & Palette", ko: "장르 및 팔레트", ja: "ジャンルとパレット",
  },
  "DOMINANTE": {
    en: "DOMINANT", pt: "DOMINANTE", it: "DOMINANTE", fr: "DOMINANT", de: "DOMINANT", ko: "주요 분위기", ja: "メインムード",
  },
  "TIEMPO PONDERADO": {
    en: "WEIGHTED TIME", pt: "TEMPO PONDERADO", it: "TEMPO PONDERATO", fr: "TEMPS PONDÉRÉ", de: "GEWICHTETE ZEIT", ko: "가중 청취 시간", ja: "加重再生時間",
  },
  "ESCUCHA NOCTURNA": {
    en: "LATE-NIGHT LISTENING", pt: "ESCUTA NOTURNA", it: "ASCOLTO NOTTURNO", fr: "ÉCOUTE NOCTURNE", de: "NACHTHÖREN", ko: "심야 청취", ja: "深夜リスニング",
  },
  "Entre 22:00 h y 06:00 h": {
    en: "Between 10 PM and 6 AM", pt: "Entre 22h e 06h", it: "Tra le 22:00 e le 06:00", fr: "Entre 22h et 06h", de: "Zwischen 22:00 und 06:00 Uhr", ko: "오후 10시 ~ 오전 6시", ja: "22:00〜06:00",
  },
  "CONFIANZA ACÚSTICA": {
    en: "ACOUSTIC CONFIDENCE", pt: "CONFIANÇA ACÚSTICA", it: "AFFIDABILITÀ ACUSTICA", fr: "CONFIANCE ACOUSTIQUE", de: "AKUSTISCHE SICHERHEIT", ko: "음향 신뢰도", ja: "音響精度",
  },
  "Tu paisaje musical": {
    en: "Your musical landscape", pt: "Sua paisagem musical", it: "Il tuo paesaggio musicale", fr: "Votre paysage musical", de: "Deine Musiklandschaft", ko: "당신의 음악 풍경", ja: "あなたの音楽風景",
  },
  "Clic para reproducir": {
    en: "Click to play", pt: "Clique para reproduzir", it: "Clicca per riprodurre", fr: "Cliquer pour lire", de: "Zum Abspielen klicken", ko: "클릭하여 재생", ja: "クリックして再生",
  },
  "Estudio Mood Shift": {
    en: "Mood Shift Studio", pt: "Estúdio Mood Shift", it: "Studio Mood Shift", fr: "Studio Mood Shift", de: "Mood Shift Studio", ko: "Mood Shift 스튜디오", ja: "Mood Shift スタジオ",
  },
  "Personalizar Banner e Identidad": {
    en: "Customize Banner & Identity", pt: "Personalizar Banner e Identidade", it: "Personalizza Banner e Identità",
    fr: "Personnaliser Bannière et Identité", de: "Banner & Identität anpassen", ko: "배너 및 프로필 꾸미기", ja: "バナーとプロフィールを編集",
  },
  "En tu archivo musical": {
    en: "In your music archive", pt: "No seu arquivo musical", it: "Nel tuo archivio musicale", fr: "Dans votre archive musicale", de: "In deinem Musikarchiv", ko: "내 음악 아카이브", ja: "あなたの音楽アーカイブ",
  },
  "Catálogo explorado": {
    en: "Explored catalog", pt: "Catálogo explorado", it: "Catalogo esplorato", fr: "Catalogue exploré", de: "Entdeckter Katalog", ko: "탐색한 카탈로그", ja: "探索したカタログ",
  },
  "MEDALLAS RECIENTES & PRIVACIDAD": {
    en: "RECENT MEDALS & PRIVACY", pt: "MEDALHAS RECENTES & PRIVACIDADE", it: "MEDAGLIE RECENTI & PRIVACY",
    fr: "MÉDAILLES RÉCENTES & CONFIDENTIALITÉ", de: "NEUESTE MEDAILLEN & DATENSCHUTZ", ko: "최근 메달 및 개인정보", ja: "最近のメダルとプライバシー",
  },
  "COLECCIÓN DE MEDALLAS DE ESTUDIO": {
    en: "STUDIO MEDAL COLLECTION", pt: "COLEÇÃO DE MEDALHAS DE ESTÚDIO", it: "COLLEZIONE MEDAGLIE STUDIO",
    fr: "COLLECTION DE MÉDAILLES STUDIO", de: "STUDIO-MEDAILLENSAMMLUNG", ko: "스튜디오 메달 컬렉션", ja: "スタジオメダルコレクション",
  },

  // ── Artist Profile & Dock ────────────────────────────────────────────────
  "Seguidores": {
    en: "Followers", pt: "Seguidores", it: "Follower", fr: "Abonnés", de: "Follower", ko: "팔로워", ja: "フォロワー",
  },
  "Apariciones": {
    en: "Appearances", pt: "Participações", it: "Apparizioni", fr: "Apparitions", de: "Gastauftritte", ko: "참여 앨범", ja: "参加作品",
  },
  "Canciones populares": {
    en: "Popular songs", pt: "Músicas populares", it: "Brani popolari", fr: "Titres populaires", de: "Beliebte Titel", ko: "인기 곡", ja: "人気の曲",
  },
  "Tiempo en tu cuenta": {
    en: "Time in your archive", pt: "Tempo na sua conta", it: "Tempo nel tuo account", fr: "Temps sur votre compte", de: "Zeit in deinem Konto", ko: "내 누적 청취 시간", ja: "累計再生時間",
  },
  "Tus sesiones": {
    en: "Your sessions", pt: "Suas sessões", it: "Le tue sessioni", fr: "Vos sessions", de: "Deine Sitzungen", ko: "내 재생 횟수", ja: "再生セッション",
  },
  "Canciones escuchadas": {
    en: "Songs heard", pt: "Músicas ouvidas", it: "Brani ascoltati", fr: "Titres écoutés", de: "Gehörte Titel", ko: "들은 곡", ja: "聴いた曲",
  },
  "Álbumes tuyos": {
    en: "Your albums", pt: "Seus álbuns", it: "I tuoi album", fr: "Vos albums", de: "Deine Alben", ko: "내 앨범", ja: "聴いたアルバム",
  },
  "Peso en tu cuenta": {
    en: "Share of your listening", pt: "Peso na sua conta", it: "Peso nel tuo account", fr: "Part de votre écoute", de: "Anteil an deiner Hörzeit", ko: "전체 청취 비중", ja: "再生シェア",
  },
  "Discografía · Álbumes": {
    en: "Discography · Albums", pt: "Discografia · Álbuns", it: "Discografia · Album", fr: "Discographie · Albums", de: "Diskografie · Alben", ko: "디스코그래피 · 앨범", ja: "ディスコグラフィ · アルバム",
  },
  "← Volver a Resumen": {
    en: "← Back to Overview", pt: "← Voltar ao Resumo", it: "← Torna a Panoramica", fr: "← Retour à l'Aperçu", de: "← Zurück zur Übersicht", ko: "← 개요로 돌아가기", ja: "← 概要に戻る",
  },
  "VISTA PREVIA DEL ÁLBUM": {
    en: "ALBUM PREVIEW", pt: "PRÉVIA DO ÁLBUM", it: "ANTEPRIMA ALBUM", fr: "APERÇU DE L'ALBUM", de: "ALBUMVORSCHAU", ko: "앨범 미리보기", ja: "アルバムプレビュー",
  },
  "Apariciones y colaboraciones": {
    en: "Appearances & collaborations", pt: "Participações e colaborações", it: "Apparizioni e collaborazioni",
    fr: "Apparitions et collaborations", de: "Gastauftritte & Kollaborationen", ko: "피처링 및 참여작", ja: "参加作品・コラボレーション",
  },
  "Primera escucha": {
    en: "First listen", pt: "Primeira escuta", it: "Primo ascolto", fr: "Première écoute", de: "Erstes Hören", ko: "첫 감상", ja: "初回再生",
  },
  "Buscar otro artista…": {
    en: "Search another artist…", pt: "Buscar outro artista…", it: "Cerca un altro artista…", fr: "Rechercher un autre artiste…", de: "Anderen Künstler suchen…", ko: "다른 아티스트 검색…", ja: "別のアーティストを検索…",
  },
  "IR AL BUSCADOR": {
    en: "GO TO SEARCH", pt: "IR PARA A BUSCA", it: "VAI ALLA RICERCA", fr: "ALLER À LA RECHERCHE", de: "ZUR SUCHE", ko: "검색으로 이동", ja: "検索へ移動",
  },
  "BUSCANDO ARTISTAS…": {
    en: "SEARCHING ARTISTS…", pt: "BUSCANDO ARTISTAS…", it: "RICERCA ARTISTI…", fr: "RECHERCHE D'ARTISTES…", de: "KÜNSTLER WERDEN GESUCHT…", ko: "아티스트 검색 중…", ja: "アーティストを検索中…",
  },
  "Reintentar carga": {
    en: "Retry loading", pt: "Tentar novamente", it: "Riprova caricamento", fr: "Réessayer", de: "Erneut laden", ko: "다시 불러오기", ja: "再読み込み",
  },
  "Abrir Playlists →": {
    en: "Open Playlists →", pt: "Abrir Playlists →", it: "Apri Playlist →", fr: "Ouvrir Playlists →", de: "Playlists öffnen →", ko: "플레이리스트 열기 →", ja: "プレイリストを開く →",
  },
  "Crear playlist automática ahora": {
    en: "Create auto playlist now", pt: "Criar playlist automática agora", it: "Crea playlist automatica ora",
    fr: "Créer une playlist auto", de: "Auto-Playlist jetzt erstellen", ko: "자동 플레이리스트 만들기", ja: "自動プレイリストを作成",
  },
  "Agregar a playlist": {
    en: "Add to playlist", pt: "Adicionar à playlist", it: "Aggiungi alla playlist", fr: "Ajouter à la playlist", de: "Zur Playlist hinzufügen", ko: "플레이리스트에 추가", ja: "プレイリストに追加",
  },
  "Nueva playlist…": {
    en: "New playlist…", pt: "Nova playlist…", it: "Nuova playlist…", fr: "Nouvelle playlist…", de: "Neue Playlist…", ko: "새 플레이리스트…", ja: "新しいプレイリスト…",
  },
  "Crear": {
    en: "Create", pt: "Criar", it: "Crea", fr: "Créer", de: "Erstellen", ko: "만들기", ja: "作成",
  },
  "Limpiar": {
    en: "Clear", pt: "Limpar", it: "Svuota", fr: "Vider", de: "Leeren", ko: "비우기", ja: "クリア",
  },
  "Siguiente": {
    en: "Next", pt: "Próxima", it: "Successivo", fr: "Suivant", de: "Weiter", ko: "다음", ja: "次へ",
  },
  "Anterior": {
    en: "Previous", pt: "Anterior", it: "Precedente", fr: "Précédent", de: "Zurück", ko: "이전", ja: "前へ",
  },
  "Portada": {
    en: "Cover", pt: "Capa", it: "Copertina", fr: "Pochette", de: "Cover", ko: "커버", ja: "ジャケット",
  },
  "Tu cuenta": {
    en: "Your account", pt: "Sua conta", it: "Il tuo account", fr: "Votre compte", de: "Dein Konto", ko: "내 계정", ja: "マイアカウント",
  },
  "EXPLORAR ARTISTAS": {
    en: "EXPLORE ARTISTS", pt: "EXPLORAR ARTISTAS", it: "ESPLORA ARTISTI", fr: "EXPLORER LES ARTISTES", de: "KÜNSTLER ENTDECKEN", ko: "아티스트 탐색", ja: "アーティストを探す",
  },
  "MONOGRAFÍA DE ARTISTA": {
    en: "ARTIST MONOGRAPH", pt: "MONOGRAFIA DO ARTISTA", it: "MONOGRAFIA ARTISTA", fr: "MONOGRAPHIE D'ARTISTE", de: "KÜNSTLER-MONOGRAFIE", ko: "아티스트 모노그래프", ja: "アーティスト特集",
  },
  "Banda sonora": {
    en: "Soundtrack", pt: "Trilha sonora", it: "Colonna sonora", fr: "Bande-son", de: "Soundtrack", ko: "사운드트랙", ja: "サウンドトラック",
  },
  "Escuchar banda sonora": {
    en: "Play soundtrack", pt: "Ouvir trilha sonora", it: "Ascolta colonna sonora", fr: "Écouter la bande-son", de: "Soundtrack abspielen", ko: "사운드트랙 듣기", ja: "サウンドトラックを再生",
  },
  "Pausar música": {
    en: "Pause music", pt: "Pausar música", it: "Pausa musica", fr: "Mettre en pause", de: "Musik pausieren", ko: "음악 일시정지", ja: "音楽を一時停止",
  },
  "Guardar Póster PNG": {
    en: "Save PNG Poster", pt: "Salvar Pôster PNG", it: "Salva Poster PNG", fr: "Enregistrer l'affiche PNG", de: "PNG-Poster speichern", ko: "PNG 포스터 저장", ja: "PNGポスターを保存",
  },
  "Guardar Playlist Replay": {
    en: "Save Replay Playlist", pt: "Salvar Playlist Replay", it: "Salva Playlist Replay", fr: "Enregistrer la Playlist Replay", de: "Replay-Playlist speichern", ko: "Replay 플레이리스트 저장", ja: "Replayプレイリストを保存",
  },
  "TU OBSESIÓN DEL PERIODO": {
    en: "YOUR TOP OBSESSION", pt: "SUA OBSESSÃO DO PERÍODO", it: "LA TUA OSSESSIONE", fr: "VOTRE OBSESSION", de: "DEIN FAVORIT", ko: "가장 많이 들은 아티스트", ja: "最も聴いたアーティスト",
  },
  "TU HIMNO #1 · EN BUCLE": {
    en: "YOUR #1 ANTHEM · ON REPEAT", pt: "SEU HINO #1 · NO LOOP", it: "IL TUO INNO #1 · IN LOOP", fr: "VOTRE HYMNE #1 · EN BOUCLE", de: "DEINE #1 HYMNE · IN DAUERSCHLEIFE", ko: "나의 #1 대표곡 · 무한 반복", ja: "あなたの#1アンセム · リピート再生",
  },
  "La banda sonora de tu momento": {
    en: "The soundtrack of your moment", pt: "A trilha sonora do seu momento", it: "La colonna sonora del tuo momento", fr: "La bande-son de votre moment", de: "Der Soundtrack deines Moments", ko: "당신의 순간을 채운 사운드트랙", ja: "あなたの瞬間を彩ったサウンドトラック",
  },
  "Tus discos de cabecera": {
    en: "Your essential records", pt: "Seus discos favoritos", it: "I tuoi dischi preferiti", fr: "Vos albums incontournables", de: "Deine Lieblingsalben", ko: "가장 아낀 앨범", ja: "お気に入りのアルバム",
  },
  "Tu pulso en cifras": {
    en: "Your pulse in numbers", pt: "Seu pulso em números", it: "Il tuo ritmo in cifre", fr: "Votre rythme en chiffres", de: "Dein Rhythmus in Zahlen", ko: "숫자로 보는 청취 리듬", ja: "数字で見るあなたのリスニング",
  },
  "Horas totales": {
    en: "Total hours", pt: "Horas totais", it: "Ore totali", fr: "Heures totales", de: "Gesamtstunden", ko: "총 시간", ja: "合計時間",
  },
  "Racha récord": {
    en: "Longest streak", pt: "Maior sequência", it: "Serie record", fr: "Série record", de: "Längste Serie", ko: "최장 연속 기록", ja: "最長連続記録",
  },
  "Comenzar Video Replay": {
    en: "Start Video Replay", pt: "Iniciar Video Replay", it: "Avvia Video Replay", fr: "Lancer le Video Replay", de: "Video Replay starten", ko: "비디오 리플레이 시작", ja: "ビデオリプレイを開始",
  },
  "Ir a estadísticas": {
    en: "Go to stats", pt: "Ir para estatísticas", it: "Vai alle statistiche", fr: "Voir les statistiques", de: "Zu den Statistiken", ko: "통계로 이동", ja: "統計を見る",
  },
  "Explorar todas las estadísticas": {
    en: "Explore all statistics", pt: "Explorar todas as estatísticas", it: "Esplora tutte le statistiche", fr: "Explorer toutes les statistiques", de: "Alle Statistiken erkunden", ko: "모든 통계 살펴보기", ja: "すべての統計を見る",
  },
  "Volver a ver Video Replay": {
    en: "Rewatch Video Replay", pt: "Rever Video Replay", it: "Rivedi Video Replay", fr: "Revoir le Video Replay", de: "Video Replay erneut ansehen", ko: "비디오 리플레이 다시 보기", ja: "ビデオリプレイをもう一度見る",
  },
  "Confirmar estimación": {
    en: "Lock in estimate", pt: "Confirmar estimativa", it: "Conferma stima", fr: "Confirmer l'estimation", de: "Schätzung bestätigen", ko: "예상 시간 확정", ja: "予想を確定する",
  },
  "Música activa": {
    en: "Music on", pt: "Música ativa", it: "Musica attiva", fr: "Musique active", de: "Musik an", ko: "음악 재생 중", ja: "音楽オン",
  },
  "Activar música": {
    en: "Enable music", pt: "Ativar música", it: "Attiva musica", fr: "Activer la musique", de: "Musik einschalten", ko: "음악 켜기", ja: "音楽をオン",
  },
  "Día Uno": {
    en: "Day One", pt: "Dia Um", it: "Giorno Uno", fr: "Jour Un", de: "Tag Eins", ko: "첫째 날", ja: "はじまりの日",
  },
  "Lo Básico": {
    en: "The Basics", pt: "O Básico", it: "Le Basi", fr: "L'Essentiel", de: "Die Basics", ko: "기본 요약", ja: "基本データ",
  },
  "La Gran Pregunta": {
    en: "The Big Question", pt: "A Grande Pergunta", it: "La Grande Domanda", fr: "La Grande Question", de: "Die große Frage", ko: "핵심 퀴즈", ja: "大きな質問",
  },
  "Tu Tiempo": {
    en: "Your Time", pt: "Seu Tempo", it: "Il Tuo Tempo", fr: "Votre Temps", de: "Deine Zeit", ko: "당신의 시간", ja: "あなたの時間",
  },
  "Tu Ritmo": {
    en: "Your Rhythm", pt: "Seu Ritmo", it: "Il Tuo Ritmo", fr: "Votre Rythme", de: "Dein Rhythmus", ko: "당신의 리듬", ja: "あなたのリズム",
  },
  "Tu Arquetipo": {
    en: "Your Archetype", pt: "Seu Arquétipo", it: "Il Tuo Archetipo", fr: "Votre Archétype", de: "Dein Archetyp", ko: "당신의 아키타입", ja: "あなたのタイプ",
  },
  "Tarjeta & Cierre": {
    en: "Share & Finale", pt: "Cartão e Final", it: "Scheda e Finale", fr: "Carte & Finale", de: "Karte & Finale", ko: "카드 및 마무리", ja: "カード＆まとめ",
  },
  "Haz clic en la carta para revelar tu título": {
    en: "Click the card to reveal your title", pt: "Clique no cartão para revelar seu título", it: "Clicca la carta per svelare il tuo titolo", fr: "Cliquez sur la carte pour révéler votre titre", de: "Klicke auf die Karte, um deinen Titel zu enthüllen", ko: "카드를 클릭해 타이틀을 공개하세요", ja: "カードをクリックしてタイプを表示",
  },
  "HISTORIA · 9:16": {
    en: "STORY · 9:16", pt: "STORY · 9:16", it: "STORIA · 9:16", fr: "STORY · 9:16", de: "STORY · 9:16", ko: "스토리 · 9:16", ja: "ストーリー · 9:16",
  },
  "PUBLICACIÓN · 1:1": {
    en: "POST · 1:1", pt: "POST · 1:1", it: "POST · 1:1", fr: "POST · 1:1", de: "POST · 1:1", ko: "게시물 · 1:1", ja: "投稿 · 1:1",
  },
  "DISCORD / DESKTOP · 16:9": {
    en: "DISCORD / DESKTOP · 16:9", pt: "DISCORD / DESKTOP · 16:9", it: "DISCORD / DESKTOP · 16:9", fr: "DISCORD / BUREAU · 16:9", de: "DISCORD / DESKTOP · 16:9", ko: "디스코드 / 데스크톱 · 16:9", ja: "Discord / デスクトップ · 16:9",
  },
};

export interface DynamicPhraseRule {
  regex: RegExp;
  format: (match: RegExpExecArray, target: TargetLocale) => string;
}

const UNIT_SONGS: PhraseRow = { en: "songs", pt: "músicas", it: "brani", fr: "titres", de: "Titel", ko: "곡", ja: "曲" };
const UNIT_SESSIONS: PhraseRow = { en: "sessions", pt: "sessões", it: "sessioni", fr: "sessions", de: "Sitzungen", ko: "회 재생", ja: "回再生" };
const UNIT_TRACKS: PhraseRow = { en: "tracks", pt: "faixas", it: "tracce", fr: "pistes", de: "Titel", ko: "트랙", ja: "曲" };
const UNIT_ALBUMS: PhraseRow = { en: "albums", pt: "álbuns", it: "album", fr: "albums", de: "Alben", ko: "앨범", ja: "アルバム" };
const UNIT_ARTISTS: PhraseRow = { en: "artists", pt: "artistas", it: "artisti", fr: "artistes", de: "Künstler", ko: "아티스트", ja: "アーティスト" };

export const DYNAMIC_PHRASE_RULES: DynamicPhraseRule[] = [
  {
    regex: /^Catálogo completo \((\d+)\)$/i,
    format: (m, l) => {
      const lbl: PhraseRow = {
        en: `Full catalog (${m[1]})`, pt: `Catálogo completo (${m[1]})`, it: `Catalogo completo (${m[1]})`,
        fr: `Catalogue complet (${m[1]})`, de: `Vollständiger Katalog (${m[1]})`, ko: `전체 카탈로그 (${m[1]})`, ja: `全カタログ (${m[1]})`,
      };
      return lbl[l];
    },
  },
  {
    regex: /^Cola de reproducción \((\d+)\)$/i,
    format: (m, l) => {
      const lbl: PhraseRow = {
        en: `Playback queue (${m[1]})`, pt: `Fila de reprodução (${m[1]})`, it: `Coda di riproduzione (${m[1]})`,
        fr: `File d'attente (${m[1]})`, de: `Warteschlange (${m[1]})`, ko: `재생 대기열 (${m[1]})`, ja: `再生キュー (${m[1]})`,
      };
      return lbl[l];
    },
  },
  {
    regex: /^RESULTADOS \((\d+)\)$/i,
    format: (m, l) => {
      const lbl: PhraseRow = {
        en: `RESULTS (${m[1]})`, pt: `RESULTADOS (${m[1]})`, it: `RISULTATI (${m[1]})`,
        fr: `RÉSULTATS (${m[1]})`, de: `ERGEBNISSE (${m[1]})`, ko: `검색 결과 (${m[1]})`, ja: `検索結果 (${m[1]})`,
      };
      return lbl[l];
    },
  },
  {
    regex: /^Playlists de (.+)$/i,
    format: (m, l) => {
      const lbl: PhraseRow = {
        en: `${m[1]} Playlists`, pt: `Playlists de ${m[1]}`, it: `Playlist di ${m[1]}`,
        fr: `Playlists de ${m[1]}`, de: `Playlists von ${m[1]}`, ko: `${m[1]} 플레이리스트`, ja: `${m[1]}のプレイリスト`,
      };
      return lbl[l];
    },
  },
  {
    regex: /^Crear playlist de (.+)$/i,
    format: (m, l) => {
      const lbl: PhraseRow = {
        en: `Create ${m[1]} playlist`, pt: `Criar playlist de ${m[1]}`, it: `Crea playlist di ${m[1]}`,
        fr: `Créer une playlist ${m[1]}`, de: `${m[1]}-Playlist erstellen`, ko: `${m[1]} 플레이리스트 만들기`, ja: `${m[1]}のプレイリストを作成`,
      };
      return lbl[l];
    },
  },
  {
    regex: /^Filtrar canciones de (.+)…$/i,
    format: (m, l) => {
      const lbl: PhraseRow = {
        en: `Filter ${m[1]} songs…`, pt: `Filtrar músicas de ${m[1]}…`, it: `Filtra brani di ${m[1]}…`,
        fr: `Filtrer les titres de ${m[1]}…`, de: `Titel von ${m[1]} filtern…`, ko: `${m[1]} 곡 필터링…`, ja: `${m[1]}の曲を絞り込む…`,
      };
      return lbl[l];
    },
  },
  {
    regex: /^(\d[\d,.]*)\s+canciones$/i,
    format: (m, l) => `${m[1]} ${UNIT_SONGS[l]}`,
  },
  {
    regex: /^(\d[\d,.]*)\s+sesiones$/i,
    format: (m, l) => `${m[1]} ${UNIT_SESSIONS[l]}`,
  },
  {
    regex: /^(\d[\d,.]*)\s+pistas$/i,
    format: (m, l) => `${m[1]} ${UNIT_TRACKS[l]}`,
  },
  {
    regex: /^(\d[\d,.]*)\s+álbumes$/i,
    format: (m, l) => `${m[1]} ${UNIT_ALBUMS[l]}`,
  },
  {
    regex: /^(\d[\d,.]*)\s+artistas$/i,
    format: (m, l) => `${m[1]} ${UNIT_ARTISTS[l]}`,
  },
  {
    regex: /^Buscar artista o cambiar perfil…$/i,
    format: (_m, l) => {
      const lbl: PhraseRow = {
        en: "Search artist or switch profile…", pt: "Buscar artista ou trocar perfil…", it: "Cerca artista o cambia profilo…",
        fr: "Rechercher un artiste…", de: "Künstler suchen oder wechseln…", ko: "아티스트 검색 또는 전환…", ja: "アーティストを検索・切替…",
      };
      return lbl[l];
    },
  },
];
