import { AutoStickerVideo } from "./AutoStickerVideo";
import { MusicSearch } from "./MusicSearch";
import Link from "next/link";
import { 
  AudioLines, BarChart3, Library, ShieldCheck, Heart, BookOpen, 
  ArrowRight, Monitor, CloudOff, Check, Database, Clock3, Headphones, 
  Disc3, UserCheck, Award, Radio, RefreshCw 
} from "lucide-react";
import { Dashboard } from "./Dashboard";
import { SupportSearch, LibraryTabs, OfficialProfileView } from "./Interactive";
import { CinematicDownload as DownloadPanel } from "./CinematicDownload";

const blocks=[
  {Icon:UserCheck,title:"Perfil musical y presencia social",description:"Foto local, nombre, usuario, biografía y país opcional. Todo privado por defecto; tú eliges qué compartir en social-privacy.json.",link:"/soporte/perfil-social",label:"Conocer el perfil",available:true},
  {Icon:Award,title:"16 Medallas Verificadas",description:"Calculadas automáticamente desde sesiones terminadas y no excluidas. Logros como Explorador, Coleccionista y Mapa sonoro.",link:"/soporte/medallas",label:"Explorar medallas",available:true},
  {Icon:AudioLines,title:"Seguimiento automático",description:"Canción, artista, álbum, aplicación y tiempo observado. El agente sigue trabajando aunque cierres la ventana de Moodm.",link:"/como-funciona",label:"Así funciona",available:true},
  {Icon:Clock3,title:"Un historial que es tuyo",description:"Consulta tus escuchas reales, busca canciones y exporta el historial en CSV. Excluye los registros que no quieras incluir en tus estadísticas.",link:"/soporte/historial",label:"Conoce el historial",available:true},
  {Icon:BarChart3,title:"Tus hábitos, con perspectiva",description:"Periodos, horarios, géneros y comparativas. Un panel diseñado para entender lo que cambia y lo que permanece.",link:"/estadisticas",label:"Explorar estadísticas",available:true},
  {Icon:Library,title:"Tu música, organizada",description:"Canciones, artistas y álbumes conectados con tu historia personal. Más contexto para cada descubrimiento.",link:"/biblioteca",label:"Explorar biblioteca",available:true},
  {Icon:BookOpen,title:"Historias detrás de la música",description:"Producción, influencias y contexto cultural. Información editorial junto a tus momentos de escucha.",link:"/historias",label:"Descubrir historias",available:false},
  {Icon:ShieldCheck,title:"Privacidad desde el principio",description:"La detección y el historial funcionan en tu equipo. Sin micrófono, grabación de audio ni ubicación.",link:"/privacidad",label:"Tus datos, explicados",available:true}
];

export function PageContent({section}:{section:string}){
  if(section==="funciones")return (
    <>
      <div className="feature-list">
        {blocks.map(({Icon,title,description,link,label,available})=>(
          <article className="feature-block" key={title}>
            <Icon size={28} strokeWidth={1.2}/>
            <div>
              <span className={"availability "+(!available?"future":"")}>{available?"Disponible en 11.3":"En desarrollo"}</span>
              <h2>{title}</h2>
              <p>{description}</p>
              <Link className="text-link" href={link}>{label}<ArrowRight size={16}/></Link>
            </div>
          </article>
        ))}
      </div>
    </>
  );

  if(section==="como-funciona")return (
    <>
      <div className="source-chips">{["Spotify","Apple Music","YouTube","Navegadores","Reproductores compatibles"].map(s=><span key={s}>{s}</span>)}</div>
      <p className="subtle">La detección depende de la información que cada reproductor comparta con Windows.</p>
      <div className="steps">
        {[
          ["01","Tú escuchas","Reproduce música en tu PC, desde tu aplicación habitual."],
          ["02","Windows comparte","El reproductor publica su sesión multimedia: canción, estado y posición."],
          ["03","Moodm registra","El agente observa la reproducción y guarda los intervalos escuchados."],
          ["04","Tu historial crece","Las pausas no suman tiempo. Cada escucha conserva su propio registro."],
          ["05","Tú lo exploras","Consulta el historial, desbloquea medallas y comparte tu perfil si así lo decides."]
        ].map(([n,title,desc])=>(
          <article className="step" key={n}><span className="number">{n}</span><h2>{title}</h2><p>{desc}</p></article>
        ))}
      </div>
      <div className="callout">Moodm no reconoce canciones grabando el sonido. Lee la información que el reproductor comparte con Windows.</div>
      <div className="split">
        <div>
          <h2>Sin conexión.<br/><em>Sin perder el hilo.</em></h2>
          <p>El detector y el almacenamiento viven en tu equipo. No hace falta conexión permanente ni cuenta obligatoria para registrar tus escuchas.</p>
          <Link className="text-link" href="/privacidad">Así cuidamos tus datos <ArrowRight size={17}/></Link>
        </div>
        <div className="privacy-card">
          <Monitor size={32}/>
          <h3>Tu PC → Tu historial</h3>
          <p style={{marginTop:20}}>Canciones · Eventos · 16 Medallas</p>
          <div className="fact-row"><span>Almacenamiento</span><strong>Local privado</strong></div>
          <div className="fact-row"><span>Sincronización</span><strong>Sincronización comunitaria opcional</strong></div>
        </div>
      </div>
      <div className="explanation" style={{marginTop:55}}>
        <h2>La precisión también significa reconocer los límites.</h2>
        <p>Las sesiones multimedia pueden incluir vídeos y pódcasts. Puedes excluirlos de tus estadísticas desde Actividad → ··· → Excluir. Si dos aplicaciones reproducen a la vez, Moodm prioriza la sesión activa.</p>
      </div>
    </>
  );

  if(section==="estadisticas")return (
    <>
      <span className="availability">Disponible en 11.3</span>
      <img className="native-capture" src="/images/moodm-stats-74.png" alt="Estadísticas de Moodm: área de evolución, distribución de géneros y mapa de escucha por horas"/>
      <p className="preview-caption">Captura real de la aplicación · datos de demostración</p>
      <div className="section-heading"><h2>Una gráfica para cada pregunta.</h2><p>Cada cifra parte de escuchas legítimamente registradas.</p></div>
      <div className="metric-grid">
        {[
          ["Tiempo escuchado","Solo el tiempo observado en reproducción, sin sumar pausas ni saltos."],
          ["Reproducciones","Una escucha se considera válida a partir de 30 segundos."],
          ["Escuchas completas","Al menos el 80 % de la duración, cuando está disponible."],
          ["16 Medallas","Hitos desbloqueados automáticamente con tu actividad."]
        ].map(([title,desc])=><article className="metric" key={title}><h3>{title}</h3><p>{desc}</p></article>)}
      </div>
      <div className="split">
        <div><span className="eyebrow">FAVORITOS Y MEDALLAS</span><h2>Lo que eliges.<br/><em>Lo que reconoces.</em></h2></div>
        <div>
          <p>Tus favoritos son los que tú marcas manualmente. Tus medallas son el reflejo objetivo de tus hábitos de escucha.</p>
          <div className="callout">Moodm analiza patrones de escucha. No decide tus gustos por ti.</div>
        </div>
      </div>
    </>
  );

  if(section==="biblioteca")return <><MusicSearch/><LibraryTabs/></>;

  if(section==="historias")return <section className="archive-web-replay"><div><span className="archive-kicker">TU MES / TU AÑO / TU HISTORIA</span><h2>Tu música,<br/><em>en retrospectiva.</em></h2><p>Abre Replay en Moodm y elige un mes o un año. Recorre tus minutos escuchados, tu artista principal, las canciones que más te acompañaron y tu actividad a través del tiempo.</p><p>Todo se calcula con el historial de tu equipo. Si un periodo no tiene escuchas o faltan géneros, Moodm te lo indica.</p><a className="archive-web-cta" href="/descargar">Descargar Moodm →</a></div><AutoStickerVideo title="Tu historia musical" /></section>;

  if(section==="privacidad")return (
    <>
      <div className="privacy-grid">
        <article className="privacy-card">
          <Monitor size={34} strokeWidth={1.3}/>
          <h2>Tu PC es el comienzo.</h2>
          <p>El historial, los eventos de reproducción y las preferencias se guardan en almacenamiento local privado en tu perfil.</p>
          <div className="fact-row"><span>Cuenta obligatoria</span><strong>No</strong></div>
          <div className="fact-row"><span>Funciona sin Internet</span><strong>Sí</strong></div>
        </article>
        <article className="privacy-card">
          <ShieldCheck size={34} strokeWidth={1.3}/>
          <h2>Privacidad social por defecto.</h2>
          <p>Tu perfil social es privado por defecto. Tus opciones se guardan localmente en social-privacy.json. Nunca se suben escuchas individuales.</p>
          <div className="fact-row"><span>Visibilidad inicial</span><strong>Privada</strong></div>
          <div className="fact-row"><span>Ubicación</span><strong>No se solicita</strong></div>
        </article>
      </div>
      <div className="split">
        <div>
          <h2>Tus datos.<br/><em>Locales por defecto; tú decides qué sale.</em></h2>
          <p>Moodm guarda en tu equipo título, artista, álbum y tiempos de reproducción. Solo salen del equipo las funciones que actives expresamente: sincronización de perfil social (auth.moodm.app), traducción de letras bajo demanda y consultas opcionales de metadatos en Last.fm.</p>
        </div>
        <ul className="privacy-list">
          {["No utiliza tu micrófono.","No graba el audio que reproduces.","No escanea tus archivos personales.","No obtiene tu ubicación.","No vende tu historial a terceros."].map(t=><li key={t}><Check size={18}/>{t}</li>)}
        </ul>
      </div>
      <div className="explanation">
        <h2>Exportar, pausar, excluir o eliminar.</h2>
        <p>Puedes pausar el seguimiento en cualquier momento, exportar en CSV o descargar tu paquete completo en JSON desde Preferencias / Cuenta, y eliminar tu cuenta junto con tu perfil social (<code>DELETE /v1/auth/account</code>). Para ejercer derechos ARCO / GDPR (acceso, rectificación, cancelación, oposición y portabilidad), escribe a <strong>soporte@moodm.app</strong>.</p>
        <p style={{marginTop:12,fontSize:13,opacity:0.85}}>Tratamiento opcional en terceros: autenticación y perfil social en <strong>auth.moodm.app</strong> (Cloudflare Workers/D1); correo transaccional de recuperación; metadatos opcionales en Last.fm y proveedores OAuth vinculables por ti. El análisis de IA (Pulse / UNDERTONE) se ejecuta localmente por defecto en tu equipo.</p>
        <Link href="/soporte/eliminar-mis-datos" className="text-link" style={{marginTop:22}}>Cómo eliminar mis datos <ArrowRight size={17}/></Link>
      </div>
    </>
  );

  if(section==="descargar")return <DownloadPanel/>;

  if(section==="requisitos")return (
    <>
      <table className="requirement-table">
        <tbody>
          {[
            ["Sistema operativo","Windows 10 versión 2004 o posterior, o Windows 11."],
            ["Arquitectura","x64 nativo para Windows 10 y Windows 11."],
            ["Internet","Opcional para el detector local; requerido para sincronización de perfil y cuenta."],
            ["Reproductores","Spotify, navegadores (Chrome, Edge, Firefox), Apple Music y reproductores multimedia."],
            ["Distribución","Instalador oficial inmersivo (.exe) de un solo clic."],
            ["Ejecutable oficial","Moodm-v15.2.8-Windows.exe para Windows 10 y 11 x64."]
          ].map(([k,v])=><tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}
        </tbody>
      </table>
      <div className="callout">La aplicación de producción se distribuye como instalador gráfico inmersivo (.exe) listo para usar.</div>
      <Link href="/soporte/deteccion-musical" className="text-link">Más sobre compatibilidad de reproductores <ArrowRight size={17}/></Link>
    </>
  );

  if(section==="soporte")return <SupportSearch/>;

  // NOVEDADES & MOODM: Embed the Official @moodm Profile & Feed Experience
  if(section==="novedades" || section==="moodm")return <OfficialProfileView/>;

  // ESTADO: Real-time service status monitor
  if(section==="estado")return (
    <div style={{maxWidth:700,margin:"0 auto"}}>
      <div style={{background:"rgba(255,255,255,0.02)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:16,padding:28,marginBottom:32}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20}}>
          <h2 style={{fontSize:20,margin:0,color:"#fff"}}>Estado general del sistema</h2>
          <span style={{background:"rgba(107,142,120,0.15)",color:"#8E9CA6",padding:"4px 12px",borderRadius:999,fontSize:13,fontWeight:600,display:"flex",alignItems:"center",gap:6}}>
            Todos los servicios principales operativos
          </span>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          {[
            ["Moodm Core (Detector Windows)","Operativo","Normal","#6B8E78"],
            ["Moodm Cloud (Servicios de Red)","Operativo","Latencia óptima","#6B8E78"],
            ["Widget Flotante (mood & moodom)","Operativo","11.3, inicio automático","#6B8E78"],
            ["Servicio Comunitario y Social","Operativo","Normal","#6B8E78"],
            ["Perfiles Musicales y Medallas 3D","Operativo","Normal","#6B8E78"],
            ["Sincronización de Perfil","Operativo","Normal","#6B8E78"],
            ["Spotify Connector","Estable","Sincronizado con sesión activa","#728994"],
            ["Sistema de Actualizaciones","Operativo","11.3 disponible","#6B8E78"]
          ].map(([name,status,detail,color])=>(
            <div key={name} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",background:"rgba(0,0,0,0.25)",borderRadius:10}}>
              <div>
                <strong style={{color:"#fff",fontSize:15}}>{name}</strong>
                <p style={{margin:"2px 0 0 0",fontSize:12,color:"rgba(255,255,255,0.5)"}}>{detail}</p>
              </div>
              <span style={{color,fontWeight:600,fontSize:13,display:"flex",alignItems:"center",gap:6}}>
                {/* dot removed */}
                {status}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="callout">
        Las incidencias técnicas se comunican inmediatamente a través de la cuenta oficial <strong>@moodm</strong> en la sección <Link href="/novedades" style={{color:"#8E9CA6"}}>Novedades</Link>.
      </div>
    </div>
  );

  if(section==="legal")return (
    <div className="legal-index">
      {[["Privacidad","/privacidad"],["Términos","/terminos"],["Licencias","/licencias"]].map(([k,v])=>(
        <Link href={v} key={v}><h3>{k}</h3><ArrowRight style={{marginTop:20}} size={20}/></Link>
      ))}
    </div>
  );

  if(section==="terminos")return (
    <div className="article">
      <h2>Condiciones generales de Moodm v15.0.1</h2>
      <p>Moodm funciona localmente por defecto y está dirigido a personas usuarias de al menos 13 años (o 16 años según jurisdicción). Si creas una cuenta opcional, puedes exportar tus datos y eliminar tu cuenta junto con tu perfil social desde Preferencias o Cuenta en cualquier momento. La Bóveda cifrada y el análisis acústico local deben usarse únicamente sobre archivos propios o autorizados del usuario, sin eludir controles DRM ni extraer catálogos de terceros. Contacto legal: <strong>soporte@moodm.app</strong>.</p>
      <h2>Servicios y marcas</h2>
      <p>Las menciones a Spotify, Apple Music, Last.fm y Windows corresponden a marcas registradas de sus respectivos titulares y se utilizan únicamente con fines de compatibilidad técnica.</p>
    </div>
  );

  if(section==="licencias")return (
    <div className="article">
      <h2>Licencias de código abierto y componentes de terceros</h2>
      <p>Moodm v15.0.1 integra librerías de código abierto y utilidades bajo sus licencias originales:</p>
      <ul>
        <li><strong>soundtouchjs (LGPL-2.1)</strong>: Procesamiento DSP de tono y velocidad. Conforme a GNU LGPL v2.1, los usuarios pueden sustituir o reenlazar versiones compatibles de esta biblioteca.</li>
        <li><strong>@coderline/alphatab (MPL-2.0)</strong>: Renderizado de partituras y tablaturas en UNDERTONE bajo Mozilla Public License 2.0.</li>
        <li><strong>GSAP (GreenSock Standard License)</strong>: Transiciones visuales de interfaz conforme a la licencia estándar de producto final de GreenSock.</li>
        <li><strong>Componentes permisivos (MIT / BSD / Apache-2.0 / ISC)</strong>: Electron, Chromium, Node.js, React, React DOM, Next.js, Vite, Vitest, Zustand, Framer Motion, Lottie-Web, Lucide React, MingCute, @noble/ciphers, tar y better-auth.</li>
      </ul>
      <p>El detalle completo se incluye en <code>THIRD-PARTY-OCEAN-LICENSE.txt</code> dentro de la aplicación de escritorio.</p>
    </div>
  );

  return (
    <div className="article">
      <h2>Arquitectura de Moodm</h2>
      <p>Moodm es una experiencia de escucha y memoria musical para Windows. Combina detección local continua en segundo plano, renderizado tridimensional interactivo de medallas, seguimiento de letras letra por letra y sincronización comunitaria privada.</p>
    </div>
  );
}

