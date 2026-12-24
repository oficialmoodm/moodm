export interface CuratedTrack {
  id: string;
  title: string;
  explicit: boolean;
  plays: string;
  duration: string;
  cover: string;
  album: string;
}

export interface CuratedAlbum {
  title: string;
  year: string;
  cover: string;
}

export interface CuratedPlaylist {
  title: string;
  subtitle: string;
  cover: string;
}

export interface CuratedAppearance {
  title: string;
  artist: string;
  year: string;
  cover: string;
}

export interface CuratedArtistProfile {
  slug: string;
  displayName: string;
  category: 'Hip-Hop / Rap' | 'R&B / Neo-Soul' | 'Alternativo / Indie' | 'Experimental / Rage';
  genres: string;
  bio: string;
  followers: string;
  albumsCount: number;
  songsCount: number;
  monthlyListeners: string;
  banner: string;
  avatar: string;
  tracks: CuratedTrack[];
  albums: CuratedAlbum[];
  playlists: CuratedPlaylist[];
  appearances: CuratedAppearance[];
  about: string[];
}

export const ARTISTS_CATALOG: Record<string, CuratedArtistProfile> = {
  'asap-rocky': {
    slug: 'asap-rocky',
    displayName: 'A$AP Rocky',
    category: 'Hip-Hop / Rap',
    genres: 'A R T I S T A   ·   R A P   ·   H I P - H O P',
    bio: 'Rakim Athelaston Mayers, conocido como A$AP Rocky, es un rapero, productor y director creativo estadounidense, referente del hip-hop contemporáneo.',
    followers: '24.8 M',
    albumsCount: 5,
    songsCount: 92,
    monthlyListeners: '38,204,119',
    banner: '/images/artist-banner-rocky.jpg',
    avatar: '/images/rocky-editorial.jpg',
    tracks: [
      {
        id: 'rocky-1',
        title: 'Praise The Lord (Da Shine)',
        explicit: true,
        plays: '1,204,389,102',
        duration: '3:25',
        cover: '/images/album-testing.jpg',
        album: 'TESTING',
      },
      {
        id: 'rocky-2',
        title: 'L$D',
        explicit: true,
        plays: '642,771,390',
        duration: '3:58',
        cover: '/images/album-at-long-last.jpg',
        album: 'AT.LONG.LAST.A$AP',
      },
      {
        id: 'rocky-3',
        title: 'Everyday',
        explicit: true,
        plays: '501,337,009',
        duration: '3:12',
        cover: '/images/album-at-long-last.jpg',
        album: 'AT.LONG.LAST.A$AP',
      },
      {
        id: 'rocky-4',
        title: 'Peso',
        explicit: true,
        plays: '398,509,778',
        duration: '3:53',
        cover: '/images/album-live-love.jpg',
        album: 'LIVE.LOVE.A$AP',
      },
      {
        id: 'rocky-5',
        title: "F**kin' Problems",
        explicit: true,
        plays: '367,871,221',
        duration: '2:38',
        cover: '/images/album-long-live.jpg',
        album: 'LONG.LIVE.A$AP',
      },
    ],
    albums: [
      { title: 'TESTING', year: '2018', cover: '/images/album-testing.jpg' },
      { title: 'AT.LONG.LAST.A$AP', year: '2015', cover: '/images/album-at-long-last.jpg' },
      { title: 'LONG.LIVE.A$AP', year: '2013', cover: '/images/album-long-live.jpg' },
      { title: 'LIVE.LOVE.A$AP', year: '2011', cover: '/images/album-live-love.jpg' },
    ],
    playlists: [
      { title: 'AFTER HOURS', subtitle: '42 canciones · Curada en Moodm', cover: '/images/rocky-editorial.jpg' },
      { title: 'ON REPEAT', subtitle: '58 canciones · Rotación continua', cover: '/images/album-testing.jpg' },
      { title: 'PERSONAL ARCHIVE', subtitle: '103 canciones · Esenciales de A$AP Rocky', cover: '/images/album-long-live.jpg' },
    ],
    appearances: [
      { title: 'Who Dat Boy', artist: 'Tyler, The Creator feat. A$AP Rocky', year: '2017', cover: '/images/artist-tyler.jpg' },
      { title: 'New Choppa', artist: 'Playboi Carti feat. A$AP Rocky', year: '2017', cover: '/images/artist-carti.jpg' },
      { title: 'Groupie Love', artist: 'Lana Del Rey feat. A$AP Rocky', year: '2017', cover: '/images/album-at-long-last.jpg' },
    ],
    about: [
      'Nacido en Harlem, Nueva York, A$AP Rocky revolucionó el sonido del hip-hop integrando psicodelia sureña, elegancia visual de alta costura y diseño sonoro vanguardista.',
      'En Moodm, su discografía destaca por la profundidad de graves, atmósfera de estudio y riqueza de metadatos integrados con letras sincronizadas.',
    ],
  },
  'the-weeknd': {
    slug: 'the-weeknd',
    displayName: 'The Weeknd',
    category: 'R&B / Neo-Soul',
    genres: 'A R T I S T A   ·   R & B   ·   S Y N T H W A V E',
    bio: 'Abel Makkonen Tesfaye es un icono global del R&B alternativo y pop cinemático, galardonado con múltiples premios y referente indiscutible de producción nocturna.',
    followers: '94.2 M',
    albumsCount: 6,
    songsCount: 118,
    monthlyListeners: '106,450,210',
    banner: '/images/artist-weeknd.jpg',
    avatar: '/images/artist-weeknd.jpg',
    tracks: [
      { id: 'wk-1', title: 'After Hours', explicit: true, plays: '1,412,900,118', duration: '6:01', cover: '/images/artist-weeknd.jpg', album: 'After Hours' },
      { id: 'wk-2', title: 'Blinding Lights', explicit: false, plays: '4,289,110,402', duration: '3:20', cover: '/images/artist-weeknd.jpg', album: 'After Hours' },
      { id: 'wk-3', title: 'Starboy', explicit: true, plays: '3,190,445,810', duration: '3:50', cover: '/images/artist-weeknd.jpg', album: 'Starboy' },
      { id: 'wk-4', title: 'The Hills', explicit: true, plays: '2,340,120,990', duration: '4:02', cover: '/images/artist-weeknd.jpg', album: 'Beauty Behind the Madness' },
      { id: 'wk-5', title: 'Out of Time', explicit: false, plays: '612,889,301', duration: '3:34', cover: '/images/artist-weeknd.jpg', album: 'Dawn FM' },
    ],
    albums: [
      { title: 'Dawn FM', year: '2022', cover: '/images/artist-weeknd.jpg' },
      { title: 'After Hours', year: '2020', cover: '/images/artist-weeknd.jpg' },
      { title: 'Starboy', year: '2016', cover: '/images/artist-weeknd.jpg' },
      { title: 'House of Balloons', year: '2011', cover: '/images/artist-weeknd.jpg' },
    ],
    playlists: [
      { title: 'MIDNIGHT SYNTH', subtitle: '45 canciones · Luces de neón y sintetizadores', cover: '/images/artist-weeknd.jpg' },
      { title: 'THE HIGHLIGHTS', subtitle: '31 canciones · Los himnos esenciales', cover: '/images/artist-weeknd.jpg' },
    ],
    appearances: [
      { title: 'Moth To A Flame', artist: 'Swedish House Mafia & The Weeknd', year: '2021', cover: '/images/artist-weeknd.jpg' },
      { title: 'Creepin’', artist: 'Metro Boomin, The Weeknd & 21 Savage', year: '2022', cover: '/images/artist-weeknd.jpg' },
    ],
    about: [
      'Desde sus oscuros mixtapes fundacionales de Toronto hasta llenar estadios con estética retro-futurista, The Weeknd define la narrativa cinematográfica del pop.',
      'Su reproducción en Moodm aprovecha el ecualizador y procesamiento Web Audio para realzar reverberaciones y sintetizadores analógicos.',
    ],
  },
  'kendrick-lamar': {
    slug: 'kendrick-lamar',
    displayName: 'Kendrick Lamar',
    category: 'Hip-Hop / Rap',
    genres: 'A R T I S T A   ·   R A P   ·   L I T E R A T U R A',
    bio: 'Kendrick Lamar Duckworth es un rapero y compositor galardonado con el Premio Pulitzer, aclamado unánimemente por su complejidad lírica y conceptual.',
    followers: '38.6 M',
    albumsCount: 6,
    songsCount: 104,
    monthlyListeners: '64,120,890',
    banner: '/images/artist-kendrick.jpg',
    avatar: '/images/artist-kendrick.jpg',
    tracks: [
      { id: 'kl-1', title: 'Money Trees', explicit: true, plays: '1,680,442,910', duration: '6:26', cover: '/images/artist-kendrick.jpg', album: 'good kid, m.A.A.d city' },
      { id: 'kl-2', title: 'HUMBLE.', explicit: true, plays: '2,310,889,120', duration: '2:57', cover: '/images/artist-kendrick.jpg', album: 'DAMN.' },
      { id: 'kl-3', title: 'PRIDE.', explicit: true, plays: '892,110,445', duration: '4:35', cover: '/images/artist-kendrick.jpg', album: 'DAMN.' },
      { id: 'kl-4', title: 'N95', explicit: true, plays: '654,209,880', duration: '3:15', cover: '/images/artist-kendrick.jpg', album: 'Mr. Morale & The Big Steppers' },
      { id: 'kl-5', title: 'Alright', explicit: true, plays: '784,992,104', duration: '3:39', cover: '/images/artist-kendrick.jpg', album: 'To Pimp a Butterfly' },
    ],
    albums: [
      { title: 'GNX', year: '2024', cover: '/images/nights-smoke-hero.jpg' },
      { title: 'Mr. Morale & The Big Steppers', year: '2022', cover: '/images/night-hero.png' },
      { title: 'DAMN.', year: '2017', cover: '/images/artist-kendrick.jpg' },
      { title: 'To Pimp a Butterfly', year: '2015', cover: '/images/rocky-editorial.jpg' },
    ],
    playlists: [
      { title: 'COMPTON STORIES', subtitle: '40 canciones · Narrativa y conciencia', cover: '/images/artist-kendrick.jpg' },
      { title: 'PULITZER ARCHIVE', subtitle: '25 obras maestras seleccionadas', cover: '/images/artist-kendrick.jpg' },
    ],
    appearances: [
      { title: 'Goosebumps', artist: 'Travis Scott feat. Kendrick Lamar', year: '2016', cover: '/images/artist-travis.jpg' },
      { title: 'Control', artist: 'Big Sean feat. Kendrick Lamar & Jay Electronica', year: '2013', cover: '/images/artist-kendrick.jpg' },
    ],
    about: [
      'Originario de Compton, California, Kendrick transformó el hip-hop en alta literatura discográfica.',
      'En Moodm, sus versos sincronizados y análisis temático permiten seguir cada rima y compás sin distracciones.',
    ],
  },
  'travis-scott': {
    slug: 'travis-scott',
    displayName: 'Travis Scott',
    category: 'Hip-Hop / Rap',
    genres: 'A R T I S T A   ·   T R A P   ·   P S I C O D E L I A',
    bio: 'Jacques Bermon Webster II, conocido como Travis Scott, es un productor y rapero líder en la creación de paisajes sonoros psicodélicos monumentales.',
    followers: '45.1 M',
    albumsCount: 5,
    songsCount: 88,
    monthlyListeners: '71,940,300',
    banner: '/images/artist-travis.jpg',
    avatar: '/images/artist-travis.jpg',
    tracks: [
      { id: 'ts-1', title: 'SICKO MODE', explicit: true, plays: '2,510,880,110', duration: '5:12', cover: '/images/artist-travis.jpg', album: 'ASTROWORLD' },
      { id: 'ts-2', title: 'goosebumps', explicit: true, plays: '2,140,559,200', duration: '4:03', cover: '/images/artist-travis.jpg', album: 'Birds in the Trap' },
      { id: 'ts-3', title: 'FE!N', explicit: true, plays: '980,450,112', duration: '3:11', cover: '/images/artist-travis.jpg', album: 'UTOPIA' },
      { id: 'ts-4', title: 'HIGHEST IN THE ROOM', explicit: true, plays: '1,560,332,800', duration: '2:55', cover: '/images/artist-travis.jpg', album: 'JACKBOYS' },
      { id: 'ts-5', title: 'MY EYES', explicit: true, plays: '810,994,220', duration: '4:11', cover: '/images/artist-travis.jpg', album: 'UTOPIA' },
    ],
    albums: [
      { title: 'UTOPIA', year: '2023', cover: '/images/artist-travis.jpg' },
      { title: 'ASTROWORLD', year: '2018', cover: '/images/artist-travis.jpg' },
      { title: 'Birds in the Trap Sing McKnight', year: '2016', cover: '/images/artist-travis.jpg' },
      { title: 'Rodeo', year: '2015', cover: '/images/artist-travis.jpg' },
    ],
    playlists: [
      { title: 'UTOPIA SESSIONS', subtitle: '38 pistas · Inmersión sonora total', cover: '/images/artist-travis.jpg' },
      { title: 'CIRCUS MAXIMUS', subtitle: '50 pistas · Energía de festivales', cover: '/images/artist-travis.jpg' },
    ],
    appearances: [
      { title: 'Praise God', artist: 'Kanye West feat. Travis Scott & Baby Keem', year: '2021', cover: '/images/artist-travis.jpg' },
    ],
    about: [
      'Pionero del diseño de sonido en el trap moderno, Travis Scott fusiona auto-tune textural con cambios radicales de tempo.',
      'Disfruta de transiciones fluidas y graves profundos con la aceleración por hardware de Moodm.',
    ],
  },
  'tyler-the-creator': {
    slug: 'tyler-the-creator',
    displayName: 'Tyler, The Creator',
    category: 'Hip-Hop / Rap',
    genres: 'A R T I S T A   ·   A L T - R A P   ·   N E O - S O U L',
    bio: 'Tyler Gregory Okonma es un productor, diseñador y compositor estadounidense dos veces ganador del Grammy, referente de versatilidad estética.',
    followers: '28.3 M',
    albumsCount: 7,
    songsCount: 110,
    monthlyListeners: '35,110,980',
    banner: '/images/artist-tyler.jpg',
    avatar: '/images/artist-tyler.jpg',
    tracks: [
      { id: 'tc-1', title: 'EARFQUAKE', explicit: false, plays: '1,490,200,340', duration: '3:10', cover: '/images/artist-tyler.jpg', album: 'IGOR' },
      { id: 'tc-2', title: 'See You Again (feat. Kali Uchis)', explicit: false, plays: '1,890,442,100', duration: '3:00', cover: '/images/artist-tyler.jpg', album: 'Flower Boy' },
      { id: 'tc-3', title: 'NEW MAGIC WAND', explicit: true, plays: '780,229,114', duration: '3:15', cover: '/images/artist-tyler.jpg', album: 'IGOR' },
      { id: 'tc-4', title: 'Sticky', explicit: true, plays: '310,400,900', duration: '4:15', cover: '/images/artist-tyler.jpg', album: 'CHROMAKOPIA' },
      { id: 'tc-5', title: 'WUSYANAME', explicit: true, plays: '540,119,800', duration: '2:01', cover: '/images/artist-tyler.jpg', album: 'CALL ME IF YOU GET LOST' },
    ],
    albums: [
      { title: 'CHROMAKOPIA', year: '2024', cover: '/images/artist-tyler.jpg' },
      { title: 'CALL ME IF YOU GET LOST', year: '2021', cover: '/images/artist-tyler.jpg' },
      { title: 'IGOR', year: '2019', cover: '/images/artist-tyler.jpg' },
      { title: 'Flower Boy', year: '2017', cover: '/images/artist-tyler.jpg' },
    ],
    playlists: [
      { title: 'CHROMA VIBES', subtitle: '48 canciones · Producción analógica y jazz-chords', cover: '/images/artist-tyler.jpg' },
    ],
    appearances: [
      { title: 'Who Dat Boy', artist: 'Tyler feat. A$AP Rocky', year: '2017', cover: '/images/artist-tyler.jpg' },
    ],
    about: [
      'De las raíces rebeldes de Odd Future a sinfonías ganadoras del Grammy, Tyler esculpe arreglos de acordes sofisticados.',
      'Su sonido cálido se complementa con la interfaz minimalista y tipografía editorial de Moodm.',
    ],
  },
  'playboi-carti': {
    slug: 'playboi-carti',
    displayName: 'Playboi Carti',
    category: 'Experimental / Rage',
    genres: 'A R T I S T A   ·   R A G E   ·   E X P E R I M E N T A L',
    bio: 'Jordan Terrell Carter, conocido como Playboi Carti, es el pionero del subgénero Rage y una de las figuras más influyentes de la moda y cultura juvenil moderna.',
    followers: '21.4 M',
    albumsCount: 4,
    songsCount: 65,
    monthlyListeners: '44,890,120',
    banner: '/images/artist-carti.jpg',
    avatar: '/images/artist-carti.jpg',
    tracks: [
      { id: 'pc-1', title: 'Magnolia', explicit: true, plays: '1,120,400,900', duration: '3:01', cover: '/images/artist-carti.jpg', album: 'Playboi Carti' },
      { id: 'pc-2', title: 'Sky', explicit: true, plays: '890,340,120', duration: '3:13', cover: '/images/artist-carti.jpg', album: 'Whole Lotta Red' },
      { id: 'pc-3', title: 'Shoota (feat. Lil Uzi Vert)', explicit: true, plays: '940,210,800', duration: '2:33', cover: '/images/artist-carti.jpg', album: 'Die Lit' },
      { id: 'pc-4', title: 'ILoveUIHateU', explicit: true, plays: '410,229,110', duration: '2:15', cover: '/images/artist-carti.jpg', album: 'Whole Lotta Red' },
      { id: 'pc-5', title: 'Fell in Luv', explicit: true, plays: '350,110,400', duration: '3:26', cover: '/images/artist-carti.jpg', album: 'Die Lit' },
    ],
    albums: [
      { title: 'I AM MUSIC', year: '2025', cover: '/images/artist-carti.jpg' },
      { title: 'Whole Lotta Red', year: '2020', cover: '/images/artist-carti.jpg' },
      { title: 'Die Lit', year: '2018', cover: '/images/artist-carti.jpg' },
      { title: 'Playboi Carti', year: '2017', cover: '/images/artist-carti.jpg' },
    ],
    playlists: [
      { title: 'OPIUM SELECTION', subtitle: '40 canciones · Rage y sintetizadores 808', cover: '/images/artist-carti.jpg' },
    ],
    appearances: [
      { title: 'Carnival', artist: 'Kanye West & Ty Dolla $ign feat. Playboi Carti', year: '2024', cover: '/images/artist-carti.jpg' },
      { title: 'New Choppa', artist: 'Playboi Carti feat. A$AP Rocky', year: '2017', cover: '/images/artist-carti.jpg' },
    ],
    about: [
      'Carti convirtió los sintetizadores Rage, voces distorsionadas y bajos saturados en un movimiento global.',
      'Experimenta su energía y cadencia rítmica con el motor de baja latencia de Moodm.',
    ],
  },
  'frank-ocean': {
    slug: 'frank-ocean',
    displayName: 'Frank Ocean',
    category: 'R&B / Neo-Soul',
    genres: 'A R T I S T A   ·   N E O - S O U L   ·   A L T - R & B',
    bio: 'Christopher Francis Ocean es un cantautor y fotógrafo elogiado universalmente por su narrativa emocional íntima y producciones de culto como Blonde y channel ORANGE.',
    followers: '29.7 M',
    albumsCount: 3,
    songsCount: 48,
    monthlyListeners: '32,450,110',
    banner: '/images/frank-ocean-blonde.png',
    avatar: '/images/frank-ocean-blonde.png',
    tracks: [
      { id: 'fo-1', title: 'Nights', explicit: true, plays: '1,280,440,900', duration: '5:07', cover: '/images/frank-ocean-blonde.png', album: 'Blonde' },
      { id: 'fo-2', title: 'Pink + White', explicit: false, plays: '1,640,210,800', duration: '3:04', cover: '/images/frank-ocean-blonde.png', album: 'Blonde' },
      { id: 'fo-3', title: 'Thinkin Bout You', explicit: false, plays: '1,420,119,300', duration: '3:20', cover: '/images/frank-ocean-blonde.png', album: 'channel ORANGE' },
      { id: 'fo-4', title: 'Lost', explicit: true, plays: '1,190,442,100', duration: '3:54', cover: '/images/frank-ocean-blonde.png', album: 'channel ORANGE' },
      { id: 'fo-5', title: 'Ivy', explicit: true, plays: '890,332,100', duration: '4:09', cover: '/images/frank-ocean-blonde.png', album: 'Blonde' },
    ],
    albums: [
      { title: 'Blonde', year: '2016', cover: '/images/frank-ocean-blonde.png' },
      { title: 'Endless', year: '2016', cover: '/images/frank-ocean-blonde.png' },
      { title: 'channel ORANGE', year: '2012', cover: '/images/frank-ocean-blonde.png' },
      { title: 'nostalgia, ULTRA', year: '2011', cover: '/images/nights-smoke-hero.jpg' },
    ],
    playlists: [
      { title: 'BLONDED RADIO', subtitle: '60 pistas · Sonidos para altas horas', cover: '/images/frank-ocean-blonde.png' },
    ],
    appearances: [
      { title: 'Purity', artist: 'A$AP Rocky feat. Frank Ocean', year: '2018', cover: '/images/album-testing.jpg' },
      { title: 'Carousel', artist: 'Travis Scott feat. Frank Ocean', year: '2018', cover: '/images/artist-travis.jpg' },
    ],
    about: [
      'Pocos artistas han dejado una marca tan imborrable con una discografía tan concisa. Frank Ocean representa la escucha íntima por excelencia.',
      'El diseño acústico de Moodm preserva cada matiz de guitarra limpia y armonía vocal.',
    ],
  },
  'tv-girl': {
    slug: 'tv-girl',
    displayName: 'TV Girl',
    category: 'Alternativo / Indie',
    genres: 'A R T I S T A   ·   I N D I E   P O P   ·   H Y P N A G O G I C',
    bio: 'Banda estadounidense de indie pop originaria de San Diego, célebre por mezclar samples de los años 60 con sintetizadores hipnagógicos y letras irónicas.',
    followers: '11.8 M',
    albumsCount: 5,
    songsCount: 74,
    monthlyListeners: '26,910,440',
    banner: '/images/tv-girl-french-exit.png',
    avatar: '/images/tv-girl-french-exit.png',
    tracks: [
      { id: 'tv-1', title: 'Lovers Rock', explicit: false, plays: '1,105,882,310', duration: '3:33', cover: '/images/tv-girl-french-exit.png', album: 'French Exit' },
      { id: 'tv-2', title: 'Not Allowed', explicit: true, plays: '982,410,120', duration: '2:47', cover: '/images/tv-girl-french-exit.png', album: 'Who Really Cares' },
      { id: 'tv-3', title: 'Cigarettes out the Window', explicit: false, plays: '641,220,900', duration: '3:18', cover: '/images/tv-girl-french-exit.png', album: 'Who Really Cares' },
      { id: 'tv-4', title: 'Blue Hair', explicit: false, plays: '589,102,440', duration: '3:31', cover: '/images/tv-girl-french-exit.png', album: 'Death of a Party Girl' },
      { id: 'tv-5', title: 'Birds Dont Sing', explicit: false, plays: '312,890,115', duration: '3:29', cover: '/images/tv-girl-french-exit.png', album: 'French Exit' },
    ],
    albums: [
      { title: 'Grapes Upon the Vine', year: '2023', cover: '/images/tv-girl-french-exit.png' },
      { title: 'Death of a Party Girl', year: '2018', cover: '/images/tv-girl-french-exit.png' },
      { title: 'Who Really Cares', year: '2016', cover: '/images/tv-girl-french-exit.png' },
      { title: 'French Exit', year: '2014', cover: '/images/tv-girl-french-exit.png' },
    ],
    playlists: [
      { title: 'FRENCH EXIT NIGHTS', subtitle: '34 canciones · Indie hipnagógico y samples vintage', cover: '/images/tv-girl-french-exit.png' },
    ],
    appearances: [],
    about: [
      'TV Girl construye collages sonoros nostálgicos que cobran nueva vida en escuchas nocturnas con auriculares.',
    ],
  },
  'skepta': {
    slug: 'skepta',
    displayName: 'Skepta',
    category: 'Hip-Hop / Rap',
    genres: 'A R T I S T A   ·   U K   G R I M E   ·   R A P',
    bio: 'Joseph Junior Adenuga, conocido como Skepta, es el máximo embajador del Grime británico y productor galardonado con el Mercury Prize por Konnichiwa.',
    followers: '8.9 M',
    albumsCount: 5,
    songsCount: 86,
    monthlyListeners: '18,420,900',
    banner: '/images/album-testing.jpg',
    avatar: '/images/album-testing.jpg',
    tracks: [
      { id: 'sk-1', title: 'Praise The Lord (Da Shine)', explicit: true, plays: '1,204,389,102', duration: '3:25', cover: '/images/album-testing.jpg', album: 'TESTING' },
      { id: 'sk-2', title: 'Shutdown', explicit: true, plays: '312,440,890', duration: '3:08', cover: '/images/album-testing.jpg', album: 'Konnichiwa' },
      { id: 'sk-3', title: 'Greaze Mode', explicit: true, plays: '245,910,330', duration: '2:48', cover: '/images/album-dmb.jpg', album: 'Ignorance Is Bliss' },
      { id: 'sk-4', title: "That's Not Me", explicit: true, plays: '198,210,400', duration: '3:05', cover: '/images/album-long-live.jpg', album: 'Konnichiwa' },
      { id: 'sk-5', title: 'Bullet From A Gun', explicit: true, plays: '134,880,120', duration: '2:51', cover: '/images/album-dmb.jpg', album: 'Ignorance Is Bliss' },
    ],
    albums: [
      { title: 'Ignorance Is Bliss', year: '2019', cover: '/images/album-dmb.jpg' },
      { title: 'Konnichiwa', year: '2016', cover: '/images/album-testing.jpg' },
      { title: 'Doin It Again', year: '2011', cover: '/images/album-long-live.jpg' },
      { title: 'Microphone Champion', year: '2009', cover: '/images/album-live-love.jpg' },
    ],
    playlists: [
      { title: 'LONDON GRIME ARCHIVE', subtitle: '45 pistas · Bajos subgraves británicos', cover: '/images/album-testing.jpg' },
    ],
    appearances: [
      { title: 'Praise The Lord (Da Shine)', artist: 'A$AP Rocky feat. Skepta', year: '2018', cover: '/images/album-testing.jpg' },
    ],
    about: [
      'Desde Tottenham, Londres, Skepta llevó la estética cruda del Grime a los escenarios más importantes del mundo.',
    ],
  },
  'fka-twigs': {
    slug: 'fka-twigs',
    displayName: 'FKA twigs',
    category: 'Experimental / Rage',
    genres: 'A R T I S T A   ·   A V A N T - P O P   ·   E L E C T R Ó N I C A',
    bio: 'Tahliah Debrett Barnett, conocida como FKA twigs, es una compositora, productora y bailarina británica que fusiona electrónica de vanguardia, R&B y arte escénico.',
    followers: '6.4 M',
    albumsCount: 4,
    songsCount: 54,
    monthlyListeners: '11,290,400',
    banner: '/images/nights-smoke-hero.jpg',
    avatar: '/images/nights-smoke-hero.jpg',
    tracks: [
      { id: 'fka-1', title: 'Fukk Sleep (feat. FKA twigs)', explicit: true, plays: '501,337,009', duration: '3:12', cover: '/images/album-testing.jpg', album: 'TESTING' },
      { id: 'fka-2', title: 'Cellophane', explicit: false, plays: '218,904,110', duration: '3:24', cover: '/images/nights-smoke-hero.jpg', album: 'MAGDALENE' },
      { id: 'fka-3', title: 'Two Weeks', explicit: true, plays: '194,332,800', duration: '4:07', cover: '/images/nights-smoke-hero.jpg', album: 'LP1' },
      { id: 'fka-4', title: 'Eusexua', explicit: false, plays: '92,410,500', duration: '4:21', cover: '/images/nights-smoke-hero.jpg', album: 'EUSEXUA' },
      { id: 'fka-5', title: 'Tears In The Club (feat. The Weeknd)', explicit: true, plays: '164,890,220', duration: '3:16', cover: '/images/artist-weeknd.jpg', album: 'CAPRISONGS' },
    ],
    albums: [
      { title: 'EUSEXUA', year: '2025', cover: '/images/nights-smoke-hero.jpg' },
      { title: 'CAPRISONGS', year: '2022', cover: '/images/artist-weeknd.jpg' },
      { title: 'MAGDALENE', year: '2019', cover: '/images/nights-smoke-hero.jpg' },
      { title: 'LP1', year: '2014', cover: '/images/album-testing.jpg' },
    ],
    playlists: [
      { title: 'AVANT-GARDE SESSIONS', subtitle: '36 canciones · Diseño sonoro tridimensional', cover: '/images/nights-smoke-hero.jpg' },
    ],
    appearances: [
      { title: 'Fukk Sleep', artist: 'A$AP Rocky feat. FKA twigs', year: '2018', cover: '/images/album-testing.jpg' },
    ],
    about: [
      'Su producción hiperdetallada brilla con claridad cristalina en el motor de alta resolución de Moodm.',
    ],
  },
  'lana-del-rey': {
    slug: 'lana-del-rey',
    displayName: 'Lana Del Rey',
    category: 'Alternativo / Indie',
    genres: 'A R T I S T A   ·   D R E A M   P O P   ·   A L T - P O P',
    bio: 'Elizabeth Woolridge Grant, conocida como Lana Del Rey, es una cantautora estadounidense cuya obra evoca un glamour cinematográfico melancólico y atemporal.',
    followers: '42.6 M',
    albumsCount: 9,
    songsCount: 142,
    monthlyListeners: '59,840,120',
    banner: '/images/album-sundress.jpg',
    avatar: '/images/album-sundress.jpg',
    tracks: [
      { id: 'ldr-1', title: 'Summertime Sadness', explicit: false, plays: '1,920,440,110', duration: '4:25', cover: '/images/album-sundress.jpg', album: 'Born To Die' },
      { id: 'ldr-2', title: 'West Coast', explicit: false, plays: '890,112,400', duration: '4:16', cover: '/images/album-sundress.jpg', album: 'Ultraviolence' },
      { id: 'ldr-3', title: 'Young And Beautiful', explicit: false, plays: '1,480,339,200', duration: '3:56', cover: '/images/album-sundress.jpg', album: 'The Great Gatsby' },
      { id: 'ldr-4', title: 'Groupie Love (feat. A$AP Rocky)', explicit: true, plays: '340,890,120', duration: '4:24', cover: '/images/album-at-long-last.jpg', album: 'Lust for Life' },
      { id: 'ldr-5', title: 'Venice Bitch', explicit: true, plays: '295,410,800', duration: '9:37', cover: '/images/album-sundress.jpg', album: 'Norman Fucking Rockwell!' },
    ],
    albums: [
      { title: 'Did you know that there’s a tunnel under Ocean Blvd', year: '2023', cover: '/images/album-sundress.jpg' },
      { title: 'Norman Fucking Rockwell!', year: '2019', cover: '/images/album-sundress.jpg' },
      { title: 'Lust for Life', year: '2017', cover: '/images/album-at-long-last.jpg' },
      { title: 'Ultraviolence', year: '2014', cover: '/images/album-sundress.jpg' },
    ],
    playlists: [
      { title: 'CINEMATIC MELANCHOLY', subtitle: '52 canciones · Cuerdas orquestales y voz analógica', cover: '/images/album-sundress.jpg' },
    ],
    appearances: [
      { title: 'Stargirl Interlude', artist: 'The Weeknd feat. Lana Del Rey', year: '2016', cover: '/images/artist-weeknd.jpg' },
    ],
    about: [
      'Sus colaboraciones con A$AP Rocky y The Weeknd unen el hip-hop contemporáneo con el dream pop clásico.',
    ],
  },
  'metro-boomin': {
    slug: 'metro-boomin',
    displayName: 'Metro Boomin',
    category: 'Hip-Hop / Rap',
    genres: 'P R O D U C T O R   ·   T R A P   ·   C I N E M Á T I C O',
    bio: 'Leland Tyler Wayne, conocido como Metro Boomin, es el productor ejecutivo más influyente del hip-hop moderno, famoso por sus transiciones orquestales oscuras.',
    followers: '19.5 M',
    albumsCount: 6,
    songsCount: 98,
    monthlyListeners: '54,190,800',
    banner: '/images/album-highjack.jpg',
    avatar: '/images/album-highjack.jpg',
    tracks: [
      { id: 'mb-1', title: 'Superhero (Heroes & Villains)', explicit: true, plays: '1,340,220,900', duration: '3:02', cover: '/images/album-highjack.jpg', album: 'HEROES & VILLAINS' },
      { id: 'mb-2', title: 'Creepin’ (with The Weeknd & 21 Savage)', explicit: true, plays: '1,620,890,400', duration: '3:41', cover: '/images/artist-weeknd.jpg', album: 'HEROES & VILLAINS' },
      { id: 'mb-3', title: 'Like That (with Future & Kendrick Lamar)', explicit: true, plays: '890,412,300', duration: '4:27', cover: '/images/artist-kendrick.jpg', album: 'WE DONT TRUST YOU' },
      { id: 'mb-4', title: 'Am I Dreaming (with A$AP Rocky)', explicit: true, plays: '610,334,800', duration: '4:16', cover: '/images/album-testing.jpg', album: 'ACROSS THE SPIDER-VERSE' },
      { id: 'mb-5', title: 'Trance (with Travis Scott & Young Thug)', explicit: true, plays: '790,118,500', duration: '3:14', cover: '/images/artist-travis.jpg', album: 'HEROES & VILLAINS' },
    ],
    albums: [
      { title: 'WE DONT TRUST YOU', year: '2024', cover: '/images/album-highjack.jpg' },
      { title: 'SPIDER-VERSE SOUNDTRACK', year: '2023', cover: '/images/album-testing.jpg' },
      { title: 'HEROES & VILLAINS', year: '2022', cover: '/images/album-highjack.jpg' },
      { title: 'NOT ALL HEROES WEAR CAPES', year: '2018', cover: '/images/artist-travis.jpg' },
    ],
    playlists: [
      { title: 'HEROES & VILLAINS MIX', subtitle: '44 pistas · Transiciones sin pausa', cover: '/images/album-highjack.jpg' },
    ],
    appearances: [
      { title: 'Am I Dreaming', artist: 'Metro Boomin, A$AP Rocky & Roisee', year: '2023', cover: '/images/album-testing.jpg' },
    ],
    about: [
      'Metro Boomin concibe cada álbum como una película sonora con transiciones continuas entre pistas.',
    ],
  },
};

export const ARTISTS_LIST = Object.values(ARTISTS_CATALOG);
