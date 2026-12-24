export interface FeatureSpec {
  key: string;
  title: string;
  badge: string;
  tagline: string;
  summary: string;
  imageSrc: string;
  highlights: { title: string; desc: string }[];
  dynamics: { step: string; label: string; text: string }[];
  specs: { label: string; value: string }[];
}

export const FEATURES_CATALOG: Record<string, FeatureSpec> = {
  experiencia: {
    key: 'experiencia',
    title: 'Reproducción avanzada & HUD',
    badge: 'MOTOR PRINCIPAL · AUDIO LOCAL',
    tagline: 'Control total de tu música, sin distracciones ni latencia.',
    summary:
      'Diseñado para melómanos y oyentes exigentes. Integra decodificación de audio de alta fidelidad, transiciones suaves y detección automática de reproducción del sistema.',
    imageSrc: '/media/demo-experiencia.jpg',
    highlights: [
      {
        title: 'Búfer de Baja Latencia',
        desc: 'Respuesta inmediata en saltos de canción, ajustes de volumen y pausa instantánea.',
      },
      {
        title: 'HUD Flotante & Minimalista',
        desc: 'Una interfaz limpia que cede todo el protagonismo a la portada, metadatos y arte del álbum.',
      },
      {
        title: 'Integración Multimedia Windows',
        desc: 'Compatibilidad nativa con las teclas de control multimedia de tu teclado y barra de tareas.',
      },
      {
        title: 'Aceleración por GPU',
        desc: 'Renderizado por hardware a 60 fps que no satura tu CPU mientras trabajas o juegas.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Detección automática',
        text: 'Moodm detecta instantáneamente archivos locales, sesiones activas y flujos de audio en tu sistema operativo.',
      },
      {
        step: '02',
        label: 'Cálculo de espectro',
        text: 'El motor analiza las frecuencias en tiempo real para generar visualizaciones fluidas y barras de ritmo.',
      },
      {
        step: '03',
        label: 'Memoria de escucha',
        text: 'Cada segundo escuchado se registra en tu base de datos local privada para nutrir tu Replay y estadísticas.',
      },
    ],
    specs: [
      { label: 'Motor de audio', value: 'Web Audio API + SoundTouchJS' },
      { label: 'Formato soportado', value: 'FLAC, MP3, WAV, AAC, ALAC' },
      { label: 'Atajos globales', value: 'Ctrl+K (Prev), Ctrl+L (Pause), Ctrl+Ñ (Next)' },
      { label: 'Procesamiento', value: 'Interfaz acelerada por GPU y análisis local bajo demanda' },
    ],
  },
  widget: {
    key: 'widget',
    title: 'Widget Flotante & Controles Compactos',
    badge: 'PRODUCTIVIDAD · SIEMPRE VISIBLE',
    tagline: 'Tu música a un clic de distancia mientras trabajas o juegas.',
    summary:
      'Un reproductor compacto que flota discretamente sobre cualquier ventana. Cambia de tamaño según tu necesidad y revela el volumen solo al agrandarlo.',
    imageSrc: '/media/demo-widget.jpg',
    highlights: [
      {
        title: 'Modo Compacto & Expandido',
        desc: 'En modo mini solo muestra portada y controles; al agrandarlo se despliega la barra de volumen y ecualizador.',
      },
      {
        title: 'Atajos Globales de Teclado',
        desc: 'Usa Ctrl+K para retroceder, Ctrl+L para pausar/reanudar, Ctrl+Ñ para siguiente y Ctrl+M para ocultar/mostrar.',
      },
      {
        title: 'Esquinas Libres de Ruido',
        desc: 'Eliminación de iconos innecesarios para mantener un marco visualmente perfecto y moderno.',
      },
      {
        title: 'Fijación Siempre Encima',
        desc: 'Posiciona el widget en cualquier monitor sin interrumpir tus aplicaciones a pantalla completa.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Activación con Ctrl+M',
        text: 'Oculta o muestra el widget instantáneamente sin importar qué aplicación tengas en primer plano.',
      },
      {
        step: '02',
        label: 'Puntero magnético',
        text: 'Al pasar el cursor sobre la portada se revelan micro-controles táctiles con transiciones suaves.',
      },
      {
        step: '03',
        label: 'Ajuste de volumen condicional',
        text: 'La barra de volumen solo aparece al extender el widget, manteniendo el tamaño mínimo súper estilizado.',
      },
    ],
    specs: [
      { label: 'Dimensiones mínimas', value: '280 × 82 px' },
      { label: 'Dimensiones ampliadas', value: '420 × 140 px' },
      { label: 'Transparencia adaptativa', value: 'Desenfoque acrílico Mica / Frosted Glass' },
      { label: 'Atajo de visibilidad', value: 'Ctrl + M' },
    ],
  },
  letras: {
    key: 'letras',
    title: 'Letras Sincronizadas & Modo Karaoke',
    badge: 'INMERSIÓN LÍRICA · TIEMPO REAL',
    tagline: 'Sigue cada palabra y vive la intención poética del artista.',
    summary:
      'Una pantalla completa tipográfica inspirada en publicaciones editoriales. Cada verso se resalta suavemente en sincronía exacta con la voz principal.',
    imageSrc: '/media/demo-letras.jpg',
    highlights: [
      {
        title: 'Sincronización Silábica y por Línea',
        desc: 'Los versos se desplazan automáticamente a medida que avanza la canción con suavizado cinemático.',
      },
      {
        title: 'Salto Interactivo',
        desc: 'Haz clic en cualquier verso para saltar directamente a ese segundo exacto de la pista.',
      },
      {
        title: 'Fondo Monocromático Dinámico',
        desc: 'La paleta tonal de la portada baña la pantalla en un gradiente sutil y elegante libre de distracciones.',
      },
      {
        title: 'Búsqueda Automática de Letras',
        desc: 'Integración con repositorios LRC globales y lectura de etiquetas embebidas en archivos ID3.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Indexación de tiempo',
        text: 'El motor decodifica los timestamps del archivo de letra y los alinea al reloj de reproducción.',
      },
      {
        step: '02',
        label: 'Desplazamiento inercial',
        text: 'La línea activa se centra automáticamente manteniendo los versos anteriores y posteriores con opacidad sutil.',
      },
      {
        step: '03',
        label: 'Modo Inmersivo Completo',
        text: 'Pulsa el icono de letras para sumergirte en una atmósfera de concierto sin marcos ni ventanas.',
      },
    ],
    specs: [
      { label: 'Formatos soportados', value: 'LRC sincronizado, ID3 USLT, TXT simple' },
      { label: 'Tipografía', value: 'Variable sans / serif con escala fluida' },
      { label: 'Latencia de scroll', value: 'Sincronización a < 20 ms' },
      { label: 'Soporte offline', value: 'Caché local automática de letras' },
    ],
  },
  biblioteca: {
    key: 'biblioteca',
    title: 'Biblioteca Inteligente & Archivo Musical',
    badge: 'GESTIÓN TOTAL · METADATOS',
    tagline: 'Todo tu catálogo organizado con portadas HD y bio de artistas.',
    summary:
      'Tu música local tratada con el respeto que merece una colección física. Escaneo veloz de carpetas, portadas en alta resolución y agrupamiento inteligente.',
    imageSrc: '/media/demo-biblioteca.jpg',
    highlights: [
      {
        title: 'Escaneo Ultrarrápido',
        desc: 'Indexa y organiza tus colecciones locales de música con metadatos y portadas integradas.',
      },
      {
        title: 'Perfiles de Artista Automáticos',
        desc: 'Genera biografías, géneros, discografías y canciones más escuchadas de cada cantante.',
      },
      {
        title: 'Gestor de Portadas Integrado',
        desc: 'Descarga y asocia carátulas en alta resolución automáticamente para eliminar discos sin portada.',
      },
      {
        title: 'Filtros & Búsqueda Instantánea',
        desc: 'Encuentra canciones por tempo, fecha de adición, género, álbum o duración en milisegundos.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Vigilancia de carpetas',
        text: 'Moodm vigila tus directorios de música y actualiza tu biblioteca automáticamente cuando añades nuevos álbumes.',
      },
      {
        step: '02',
        label: 'Normalización de etiquetas',
        text: 'Corrige nombres de artistas, números de pista y años de lanzamiento con reglas limpias.',
      },
      {
        step: '03',
        label: 'Navegación editorial',
        text: 'Explora por artistas de cabecera, álbumes esenciales o listas cronológicas con fluidez absoluta.',
      },
    ],
    specs: [
      { label: 'Capacidad recomendada', value: '+100,000 pistas' },
      { label: 'Almacenamiento', value: 'Base local cifrada en el equipo' },
      { label: 'Resolución de portadas', value: 'Hasta 1400 × 1400 px con caché optimizada' },
      { label: 'Privacidad', value: 'Local por defecto; envío opcional con tu permiso' },
    ],
  },
  estadisticas: {
    key: 'estadisticas',
    title: 'Estadísticas & Analítica de Escucha',
    badge: 'MÉTRICAS REALES · HÁBITOS',
    tagline: 'Descubre patrones, horas de mayor concentración y tus artistas clave.',
    summary:
      'Convierte tus horas de música en hermosas gráficas y visualizaciones analíticas. Sin sesgos de algoritmos externos: tus datos reales y transparentes.',
    imageSrc: '/media/demo-estadisticas.jpg',
    highlights: [
      {
        title: 'Espectro Horario & Hábitos',
        desc: 'Visualiza qué horas del día escuchas música con mayor intensidad (sesiones matutinas, tarde o madrugada).',
      },
      {
        title: 'Artistas de Cabecera',
        desc: 'Métricas de dominancia porcentual que muestran la proporción exacta de tiempo dedicada a cada autor.',
      },
      {
        title: 'Consistencia Semanal',
        desc: 'Indicador de días activos y minutos netos reproducidos para medir tu fidelidad musical.',
      },
      {
        title: 'Sin Duplicados Fantasma',
        desc: 'Algoritmo inteligente que evita registrar la misma canción repetidas veces si la saltas o retrocedes.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Registro de escucha real',
        text: 'Una escucha se registra como válida a partir de 30 segundos observados, completada desde el 80% de la pista y omitida por debajo del 30%.',
      },
      {
        step: '02',
        label: 'Agregación cronológica',
        text: 'Los datos se agrupan por semana, mes y año para reflejar tu evolución y etapas musicales.',
      },
      {
        step: '03',
        label: 'Generación de Replay',
        text: 'Tus estadísticas alimentan directamente el resumen de Moodm Replay ’26.',
      },
    ],
    specs: [
      { label: 'Precisión de tracking', value: 'Muestreo por segundo de reproducción real' },
      { label: 'Intervalos visuales', value: '7 días, 30 días, 365 días y All-Time' },
      { label: 'Exportación', value: 'JSON, CSV y tarjetas compartibles' },
      { label: 'Almacenamiento', value: 'Local y privado en tu equipo' },
    ],
  },
  playlists: {
    key: 'playlists',
    title: 'Colecciones Personales & Playlists',
    badge: 'ORGANIZACIÓN · CURADURÍA',
    tagline: 'Colecciones hechas por ti, ordenadas para cada estado de ánimo.',
    summary:
      'Organiza tu historia musical a tu manera. Crea selecciones temáticas, define carátulas personalizadas y mezcla géneros con transiciones armoniosas.',
    imageSrc: '/media/demo-playlists.jpg',
    highlights: [
      {
        title: 'Composición Editorial',
        desc: 'Cada playlist cuenta con portada de alta calidad, contador de pistas y duración acumulada.',
      },
      {
        title: 'Listas Inteligentes',
        desc: 'Genera colecciones automáticas como ON REPEAT, AFTER HOURS o ARCHIVO PERSONAL.',
      },
      {
        title: 'Arrastrar & Soltar',
        desc: 'Reordena tus canciones con arrastre intuitivo y añade pistas directamente desde cualquier vista.',
      },
      {
        title: 'Exportación M3U8',
        desc: 'Lleva tus playlists a otros reproductores o dispositivos portátiles sin perder el orden.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Creación con un clic',
        text: 'Crea una playlist nueva al instante y asígnale un nombre, descripción y carátula personalizada.',
      },
      {
        step: '02',
        label: 'Curaduría fluida',
        text: 'Añade pistas desde la biblioteca, perfiles de artistas o el historial de escuchas recientes.',
      },
      {
        step: '03',
        label: 'Reproducción continua',
        text: 'Activa modo aleatorio inteligente que prioriza transiciones de tonalidad y tempo coherente.',
      },
    ],
    specs: [
      { label: 'Formatos de lista', value: 'M3U, M3U8, PLS y formato nativo Moodm' },
      { label: 'Límite de canciones', value: 'Ilimitado por playlist' },
      { label: 'Modos de reproducción', value: 'Secuencial, Loop, Shuffle inteligente' },
      { label: 'Copia de seguridad', value: 'Sincronización opcional de archivo local' },
    ],
  },
  replay: {
    key: 'replay',
    title: 'Moodm Replay ’26',
    badge: 'MEMORIA MUSICAL',
    tagline: 'Tu año en música convertido en una historia editorial.',
    summary:
      'Replay analiza tus hábitos musicales, álbumes favoritos, minutos reproducidos y artistas insignias para crear una presentación cinematográfica de tu año musical.',
    imageSrc: '/media/replay-editorial.jpg',
    highlights: [
      {
        title: '7 Secuencias Editoriales',
        desc: 'Apertura, Memoria, Replay, Transición, Playlists, Producto y Cierre en composición estética limpia.',
      },
      {
        title: 'Tarjetas de Logros Musicales',
        desc: 'Descubre tu artista más reproducido, disco del año y minutos totales con contadores precisos.',
      },
      {
        title: 'Composición Monocroma',
        desc: 'Negros profundos, tipografía editorial serif y fotografía con grano analógico sin estridencias.',
      },
      {
        title: 'Descarga Directa de Resumen',
        desc: 'Guarda tarjetas de tu resumen musical para archivar o compartir con tus amigos.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Compilación de recuerdos',
        text: 'Moodm analiza tus artistas más escuchados, álbum insigne y minutos totales para componer tu resumen.',
      },
      {
        step: '02',
        label: 'Composición tipográfica',
        text: 'Tarjetas editoriales con números y métricas de escucha ordenadas cronológicamente.',
      },
      {
        step: '03',
        label: 'Exportación de archivo',
        text: 'Guarda tu resumen en imágenes limpias listas para coleccionar o compartir.',
      },
    ],
    specs: [
      { label: 'Periodos de cálculo', value: 'Anual (Replay ’26) y Mensual continuo' },
      { label: 'Métricas analizadas', value: 'Artistas, álbumes, pistas, minutos y horarios' },
      { label: 'Diseño visual', value: 'Tipografía Georgia/Cormorant en paleta #09090a y #f7f5f0' },
      { label: 'Privacidad', value: 'Cálculo local en tu equipo; tú decides qué compartir' },
    ],
  },
  social: {
    key: 'social',
    title: 'Social & Perfiles de Comunidad',
    badge: 'CONEXIÓN · PRIVACIDAD PRIMERO',
    tagline: 'Local por defecto; tú decides qué compartir.',
    summary:
      'Conecta con personas que comparten tu gusto musical. Muestra tus insignias, artistas de cabecera y playlists sin trackers corporativos ni venta de datos.',
    imageSrc: '/media/demo-social.jpg',
    highlights: [
      {
        title: 'Perfil Público Personalizable',
        desc: 'Define tu bio, carátula destacada y selecciona qué estadísticas deseas hacer públicas o privadas.',
      },
      {
        title: 'Medallas & Insignias',
        desc: 'Desbloquea reconocimientos como "Escucha Nocturna", "Pionero del Álbum" o "Fidelidad de Artista".',
      },
      {
        title: 'Control de Privacidad Granular',
        desc: 'Tú decides si tu perfil es 100% offline y local o visible mediante enlace personal compartible.',
      },
      {
        title: 'Descubrimiento sin Algoritmos Basura',
        desc: 'Explora listas curadas por personas reales y amantes de la música, no feeds diseñados para engancharte.',
      },
    ],
    dynamics: [
      {
        step: '01',
        label: 'Configura tu alias',
        text: 'Elige tu nombre de usuario único y avatar de cabecera sin necesidad de registrar números de teléfono.',
      },
      {
        step: '02',
        label: 'Selecciona tus piezas insignias',
        text: 'Elige hasta 3 canciones y 1 álbum que definan tu personalidad sonora actual.',
      },
      {
        step: '03',
        label: 'Comparte tu tarjeta musical',
        text: 'Genera enlaces limpios a /u/nombre-de-usuario para que tus amigos exploren tu archivo de canciones.',
      },
    ],
    specs: [
      { label: 'Privacidad por defecto', value: 'Local y anónimo hasta que decidas compartir' },
      { label: 'Ruta de usuario', value: '/u/[username]' },
      { label: 'Insignias disponibles', value: '16 medallas de logro musical' },
      { label: 'Integración', value: 'Tarjetas enriquecidas Open Graph y Twitter Cards' },
    ],
  },
};


export type FeatureSlug =
  | 'experiencia'
  | 'widget'
  | 'letras'
  | 'biblioteca'
  | 'estadisticas'
  | 'playlists'
  | 'replay'
  | 'social';

export interface FeatureInfo {
  slug: FeatureSlug;
  num: string;
  eyebrow: string;
  title: string;
  tagline: string;
  subtitle: string;
  videoCaption: string;
  metrics: { label: string; value: string }[];
  deepDiveSections: {
    step: string;
    heading: string;
    description: string;
    dynamics: string;
  }[];
  workflow: { title: string; detail: string }[];
}

export const FEATURES_LIST: FeatureInfo[] = Object.values(FEATURES_CATALOG).map((spec, index) => ({
  slug: spec.key as FeatureSlug,
  num: `0${index + 1}`,
  eyebrow: spec.badge,
  title: spec.title,
  tagline: spec.tagline,
  subtitle: spec.summary,
  videoCaption: `${spec.title} · Sticker interactivo en encuadre`,
  metrics: spec.specs.map((s) => ({ label: s.label, value: s.value })),
  deepDiveSections: spec.highlights.map((h, i) => ({
    step: `0${i + 1}`,
    heading: h.title,
    description: h.desc,
    dynamics: spec.dynamics[i % spec.dynamics.length]?.text ?? h.desc,
  })),
  workflow: spec.dynamics.map((d) => ({
    title: d.label,
    detail: d.text,
  })),
}));

export function getFeatureBySlug(slug: string): FeatureInfo {
  return FEATURES_LIST.find((f) => f.slug === slug) ?? FEATURES_LIST[0];
}
