'use client';

import React, { useMemo, useState } from 'react';
import { ARTISTS_LIST, type CuratedArtistProfile } from '../lib/artists';

interface CatalogArtistEntry {
  name: string;
  genre: string;
  origin: string;
  signatureWork: string;
}

export const EXTENSIVE_CATALOG: Record<string, CatalogArtistEntry[]> = {
  'Hip-Hop & Rap': [
    { name: 'A$AP Rocky', genre: 'Hip-Hop Experimental', origin: 'Harlem, NY', signatureWork: 'TESTING · LIVE.LOVE.A$AP' },
    { name: 'Kendrick Lamar', genre: 'West Coast Hip-Hop', origin: 'Compton, CA', signatureWork: 'good kid, m.A.A.d city · DAMN.' },
    { name: 'Travis Scott', genre: 'Psychedelic Trap', origin: 'Houston, TX', signatureWork: 'ASTROWORLD · UTOPIA' },
    { name: 'Tyler, The Creator', genre: 'Alternative Hip-Hop', origin: 'Los Ángeles, CA', signatureWork: 'IGOR · CALL ME IF YOU GET LOST' },
    { name: 'Kanye West', genre: 'Avant-Hip-Hop', origin: 'Chicago, IL', signatureWork: 'My Beautiful Dark Twisted Fantasy' },
    { name: 'Future', genre: 'Atlanta Trap', origin: 'Atlanta, GA', signatureWork: 'DS2 · I NEVER LIKED YOU' },
    { name: 'Metro Boomin', genre: 'Cinematic Trap', origin: 'St. Louis, MO', signatureWork: 'HEROES & VILLAINS' },
    { name: '21 Savage', genre: 'Trap / UK-Atlanta', origin: 'Atlanta, GA', signatureWork: 'american dream · i am > i was' },
    { name: 'Playboi Carti', genre: 'Rage / Avant-Trap', origin: 'Atlanta, GA', signatureWork: 'Whole Lotta Red · Die Lit' },
    { name: 'Don Toliver', genre: 'Melodic Trap', origin: 'Houston, TX', signatureWork: 'HARDSTONE PSYCHO · Love Sick' },
    { name: 'Baby Keem', genre: 'Alternative Rap', origin: 'Las Vegas, NV', signatureWork: 'The Melodic Blue' },
    { name: 'J. Cole', genre: 'Conscious Hip-Hop', origin: 'Fayetteville, NC', signatureWork: '2014 Forest Hills Drive' },
    { name: 'Drake', genre: 'Hip-Hop / R&B', origin: 'Toronto, Canadá', signatureWork: 'Take Care · Nothing Was the Same' },
    { name: 'Nas', genre: 'East Coast Rap', origin: 'Queensbridge, NY', signatureWork: 'Illmatic · King’s Disease III' },
    { name: 'Jay-Z', genre: 'East Coast Hip-Hop', origin: 'Brooklyn, NY', signatureWork: 'The Blueprint · 4:44' },
    { name: 'MF DOOM', genre: 'Abstract Hip-Hop', origin: 'Long Island, NY', signatureWork: 'Madvillainy · MM..FOOD' },
    { name: 'J Dilla', genre: 'Instrumental Hip-Hop', origin: 'Detroit, MI', signatureWork: 'Donuts' },
    { name: 'Mac Miller', genre: 'Jazz Rap / Neo-Soul', origin: 'Pittsburgh, PA', signatureWork: 'Swimming · Circles' },
    { name: 'Pusha T', genre: 'Hardcore Hip-Hop', origin: 'Virginia Beach, VA', signatureWork: 'DAYTONA · It’s Almost Dry' },
    { name: 'Denzel Curry', genre: 'Southern Hip-Hop', origin: 'Carol City, FL', signatureWork: 'Melt My Eyez See Your Future' },
    { name: 'Vince Staples', genre: 'West Coast Electronic Rap', origin: 'Long Beach, CA', signatureWork: 'Big Fish Theory · Dark Times' },
    { name: 'Earl Sweatshirt', genre: 'Experimental Rap', origin: 'Los Ángeles, CA', signatureWork: 'Some Rap Songs' },
    { name: 'Freddie Gibbs', genre: 'Gangsta / Jazz Rap', origin: 'Gary, IN', signatureWork: 'Piñata · Alfredo' },
    { name: 'Joey Bada$$', genre: 'Boom Bap Revival', origin: 'Brooklyn, NY', signatureWork: '1999 · 2000' },
    { name: 'Skepta', genre: 'UK Grime', origin: 'Londres, UK', signatureWork: 'Konnichiwa · Ignorance Is Bliss' },
    { name: 'Little Simz', genre: 'UK Hip-Hop / Orchestral Soul', origin: 'Londres, UK', signatureWork: 'Sometimes I Might Be Introvert' },
    { name: 'Dave', genre: 'UK Rap', origin: 'Londres, UK', signatureWork: 'Psychodrama' },
    { name: 'Central Cee', genre: 'UK Drill', origin: 'Londres, UK', signatureWork: '23 · Wild West' },
    { name: 'JPEGMAFIA', genre: 'Experimental Industrial Rap', origin: 'Baltimore, MD', signatureWork: 'LP! · I LAY DOWN MY LIFE FOR YOU' },
    { name: 'Kid Cudi', genre: 'Psychedelic Hip-Hop', origin: 'Cleveland, OH', signatureWork: 'Man on the Moon' },
  ],
  'R&B & Soul': [
    { name: 'The Weeknd', genre: 'Dark R&B / Synthwave', origin: 'Toronto, Canadá', signatureWork: 'After Hours · Dawn FM' },
    { name: 'Frank Ocean', genre: 'Avant-Soul / R&B', origin: 'Long Beach, CA', signatureWork: 'Blonde · channel ORANGE' },
    { name: 'SZA', genre: 'Alternative R&B', origin: 'St. Louis, MO', signatureWork: 'SOS · Ctrl' },
    { name: 'Daniel Caesar', genre: 'Neo-Soul / Gospel R&B', origin: 'Toronto, Canadá', signatureWork: 'Freudian · NEVER ENOUGH' },
    { name: 'Steve Lacy', genre: 'Indie Funk / R&B', origin: 'Compton, CA', signatureWork: 'Gemini Rights' },
    { name: 'Brent Faiyaz', genre: 'Nocturnal R&B', origin: 'Columbia, MD', signatureWork: 'WASTELAND · Fuck The World' },
    { name: 'Sampha', genre: 'Electronic Soul', origin: 'Londres, UK', signatureWork: 'Lahai · Process' },
    { name: 'Solange', genre: 'Art Soul', origin: 'Houston, TX', signatureWork: 'When I Get Home · A Seat at the Table' },
    { name: 'Erykah Badu', genre: 'Neo-Soul', origin: 'Dallas, TX', signatureWork: 'Baduizm · Mama’s Gun' },
    { name: 'D’Angelo', genre: 'Neo-Soul / Funk', origin: 'Richmond, VA', signatureWork: 'Voodoo · Black Messiah' },
    { name: 'Sade', genre: 'Smooth Soul / Sophisti-Pop', origin: 'Londres, UK', signatureWork: 'Love Deluxe · Diamond Life' },
    { name: 'Kali Uchis', genre: 'Dream Soul / Latin R&B', origin: 'Pereira / Virginia', signatureWork: 'Isolation · ORQUÍDEAS' },
    { name: 'Jorja Smith', genre: 'UK R&B / Soul', origin: 'Walsall, UK', signatureWork: 'Lost & Found · falling or flying' },
    { name: 'Childish Gambino', genre: 'Psychedelic Funk / R&B', origin: 'Stone Mountain, GA', signatureWork: '“Awaken, My Love!” · Because the Internet' },
    { name: 'Miguel', genre: 'Psychedelic R&B', origin: 'Los Ángeles, CA', signatureWork: 'Kaleidoscope Dream' },
    { name: 'Kehlani', genre: 'Contemporary R&B', origin: 'Oakland, CA', signatureWork: 'It Was Good Until It Wasn’t' },
    { name: 'Summer Walker', genre: 'Alternative R&B', origin: 'Atlanta, GA', signatureWork: 'Over It · Still Over It' },
    { name: '6LACK', genre: 'Moody Trap Soul', origin: 'Atlanta, GA', signatureWork: 'FREE 6LACK' },
    { name: 'Giveon', genre: 'Baritone Soul', origin: 'Long Beach, CA', signatureWork: 'When It’s All Said And Done' },
    { name: 'Blood Orange', genre: 'Bedroom Synth-Soul', origin: 'Londres / NY', signatureWork: 'Negro Swan · Freetown Sound' },
  ],
  'En Español': [
    { name: 'Rosalía', genre: 'Flamenco Experimental / Vanguardia', origin: 'Barcelona, España', signatureWork: 'MOTOMAMI · El Mal Querer' },
    { name: 'Bad Bunny', genre: 'Urbano / Caribe Contemporáneo', origin: 'San Juan, PR', signatureWork: 'Un Verano Sin Ti · YHLQMDLG' },
    { name: 'C. Tangana', genre: 'Nuevo Folclore / Hip-Hop', origin: 'Madrid, España', signatureWork: 'El Madrileño · Ídolo' },
    { name: 'Rauw Alejandro', genre: 'R&B Urbano / Synth-Pop', origin: 'San Juan, PR', signatureWork: 'SATURNO · VICE VERSA' },
    { name: 'Tainy', genre: 'Producción Electrónica / Reggaetón', origin: 'San Juan, PR', signatureWork: 'DATA' },
    { name: 'Feid', genre: 'Reggaetón Nocturno', origin: 'Medellín, Colombia', signatureWork: 'FERXXOCALIPSIS · INTER SHIBUYA' },
    { name: 'Mora', genre: 'Synth Urbano', origin: 'San Juan, PR', signatureWork: 'ESTRELLA · MICRODOSIS' },
    { name: 'Álvaro Díaz', genre: 'Alternative Urbano', origin: 'San Juan, PR', signatureWork: 'SAYONARA · Felicilandia' },
    { name: 'Nathy Peluso', genre: 'Latin Avant-Soul / Salsa', origin: 'Buenos Aires / Madrid', signatureWork: 'GRASA · Calambre' },
    { name: 'Gustavo Cerati', genre: 'Art Rock / Electrónica', origin: 'Buenos Aires, Argentina', signatureWork: 'Bocanada · Ahí Vamos' },
    { name: 'Soda Stereo', genre: 'New Wave / Post-Punk Latino', origin: 'Buenos Aires, Argentina', signatureWork: 'Dynamo · Canción Animal' },
    { name: 'Luis Alberto Spinetta', genre: 'Jazz Rock Poético', origin: 'Buenos Aires, Argentina', signatureWork: 'Artaud · Jardín de los Presentes' },
    { name: 'Charly García', genre: 'Art Rock / Synth-Pop', origin: 'Buenos Aires, Argentina', signatureWork: 'Clics Modernos · Piano Bar' },
    { name: 'Natalia Lafourcade', genre: 'Folclore Contemporáneo', origin: 'Ciudad de México', signatureWork: 'De Todas las Flores · Musas' },
    { name: 'Julieta Venegas', genre: 'Indie Pop / Folk', origin: 'Tijuana, México', signatureWork: 'Sí · Limón y Sal' },
    { name: 'Zoé', genre: 'Space Rock / Psicodelia', origin: 'Cuernavaca, México', signatureWork: 'Memo Rex Commander · Rocanlover' },
    { name: 'Café Tacvba', genre: 'Rock Alternativo / Vanguardia', origin: 'Ciudad Satélite, México', signatureWork: 'Re · Cuatro Caminos' },
    { name: 'Peso Pluma', genre: 'Regional Contemporáneo', origin: 'Guadalajara, México', signatureWork: 'GÉNESIS' },
    { name: 'Junior H', genre: 'Sad Sierreño / Trap', origin: 'Guanajuato, México', signatureWork: '$AD BOYZ 4 LIFE II' },
    { name: 'Bizarrap', genre: 'Electrónica / Music Sessions', origin: 'Buenos Aires, Argentina', signatureWork: 'BZRP Music Sessions' },
    { name: 'Duki', genre: 'Trap Argentino', origin: 'Buenos Aires, Argentina', signatureWork: 'Desde el Fin del Mundo · Ameri' },
    { name: 'WOS', genre: 'Rap Alternativo / Rock', origin: 'Buenos Aires, Argentina', signatureWork: 'OSCURO ÉXTASIS · DESCARTABLE' },
    { name: 'Trueno', genre: 'Hip-Hop / Boom Bap', origin: 'La Boca, Buenos Aires', signatureWork: 'EL ÚLTIMO BAILE · Bien o Mal' },
    { name: 'Milo j', genre: 'Folclore Urbano / Alternativo', origin: 'Morón, Argentina', signatureWork: '111 · en dormir sin Madrid' },
  ],
  'Alternativo & Indie': [
    { name: 'Tame Impala', genre: 'Psychedelic Synth-Rock', origin: 'Perth, Australia', signatureWork: 'Currents · Lonerism' },
    { name: 'Radiohead', genre: 'Art Rock / Electronic', origin: 'Oxford, UK', signatureWork: 'In Rainbows · Kid A · OK Computer' },
    { name: 'Arctic Monkeys', genre: 'Indie Rock / Lounge Noir', origin: 'Sheffield, UK', signatureWork: 'AM · Tranquility Base Hotel & Casino' },
    { name: 'The Strokes', genre: 'Garage Rock Revival', origin: 'Nueva York, NY', signatureWork: 'Is This It · The New Abnormal' },
    { name: 'Lana Del Rey', genre: 'Chamber Pop / Americana', origin: 'Nueva York / LA', signatureWork: 'Norman Fucking Rockwell! · Born to Die' },
    { name: 'Gorillaz', genre: 'Virtual Alt-Pop / Dub', origin: 'Londres, UK', signatureWork: 'Demon Days · Plastic Beach' },
    { name: 'Bon Iver', genre: 'Folktronica / Indie Folk', origin: 'Eau Claire, WI', signatureWork: '22, A Million · For Emma, Forever Ago' },
    { name: 'Beach House', genre: 'Dream Pop', origin: 'Baltimore, MD', signatureWork: 'Bloom · Depression Cherry' },
    { name: 'Clairo', genre: 'Soft Rock / Indie Chamber', origin: 'Atlanta, GA', signatureWork: 'Charm · Sling' },
    { name: 'Phoebe Bridgers', genre: 'Indie Folk', origin: 'Pasadena, CA', signatureWork: 'Punisher' },
    { name: 'Mitski', genre: 'Art Indie', origin: 'Nueva York, NY', signatureWork: 'Be the Cowboy · The Land Is Inhospitable' },
    { name: 'The Marías', genre: 'Psychedelic Soul / Indie', origin: 'Los Ángeles, CA', signatureWork: 'Submarine · CINEMA' },
    { name: 'Cigarettes After Sex', genre: 'Ambient Dream Pop', origin: 'El Paso, TX', signatureWork: 'Cigarettes After Sex · Cry' },
    { name: 'Mac DeMarco', genre: 'Slacker Indie', origin: 'Duncan, Canadá', signatureWork: 'Salad Days · 2' },
    { name: 'King Krule', genre: 'Post-Punk / Jazz Noir', origin: 'Londres, UK', signatureWork: 'The OOZ · Space Heavy' },
    { name: 'Fontaines D.C.', genre: 'Post-Punk Contemporáneo', origin: 'Dublín, Irlanda', signatureWork: 'Romance · Skinty Fia' },
    { name: 'Björk', genre: 'Avant-Garde / Art Pop', origin: 'Reikiavik, Islandia', signatureWork: 'Vespertine · Homogenic' },
    { name: 'Massive Attack', genre: 'Trip-Hop', origin: 'Bristol, UK', signatureWork: 'Mezzanine · Blue Lines' },
    { name: 'Portishead', genre: 'Trip-Hop Noir', origin: 'Bristol, UK', signatureWork: 'Dummy · Third' },
    { name: 'Cocteau Twins', genre: 'Ethereal Wave / Dream Pop', origin: 'Grangemouth, Escocia', signatureWork: 'Heaven or Las Vegas' },
  ],
  'Electrónica & Club': [
    { name: 'Daft Punk', genre: 'French House / Electro', origin: 'París, Francia', signatureWork: 'Random Access Memories · Discovery' },
    { name: 'Fred again..', genre: 'UK Garage / Emotional Club', origin: 'Londres, UK', signatureWork: 'Actual Life 1–3 · ten days' },
    { name: 'Kaytranada', genre: 'House / Neo-Soul Bounce', origin: 'Montreal, Canadá', signatureWork: '99.9% · BUBBA · TIMELESS' },
    { name: 'Aphex Twin', genre: 'IDM / Ambient Techno', origin: 'Cornwall, UK', signatureWork: 'Selected Ambient Works 85–92' },
    { name: 'Burial', genre: 'Future Garage / Dubstep', origin: 'Londres, UK', signatureWork: 'Untrue' },
    { name: 'Four Tet', genre: 'Folktronica / Microhouse', origin: 'Londres, UK', signatureWork: 'There Is Love in You · Three' },
    { name: 'Jamie xx', genre: 'UK Bass / Indie Club', origin: 'Londres, UK', signatureWork: 'In Colour · In Waves' },
    { name: 'Bicep', genre: 'Melodic Breakbeat', origin: 'Belfast, Irlanda del Norte', signatureWork: 'Bicep · Isles' },
    { name: 'Disclosure', genre: 'UK Garage / House', origin: 'Surrey, UK', signatureWork: 'Settle · Energy' },
    { name: 'Justice', genre: 'Electro House', origin: 'París, Francia', signatureWork: 'Cross (✝) · Hyperdrama' },
    { name: 'Gesaffelstein', genre: 'Dark Techno / Industrial', origin: 'Lyon, Francia', signatureWork: 'Aleph · GAMMA' },
    { name: 'Flume', genre: 'Future Bass / Experimental', origin: 'Sídney, Australia', signatureWork: 'Hi This Is Flume · Skin' },
    { name: 'Arca', genre: 'Deconstructed Club', origin: 'Caracas / Barcelona', signatureWork: 'KiCk i · Mutant' },
    { name: 'SOPHIE', genre: 'Hyperpop / Avant-Electronic', origin: 'Glasgow, Escocia', signatureWork: 'OIL OF EVERY PEARL’S UN-INSIDES' },
    { name: 'Flying Lotus', genre: 'Wonky / Nu-Jazz', origin: 'Los Ángeles, CA', signatureWork: 'Cosmogramma · You’re Dead!' },
    { name: 'Nicolas Jaar', genre: 'Experimental Deep Electronic', origin: 'Nueva York / Santiago', signatureWork: 'Space Is Only Noise · Sirens' },
    { name: 'RÜFÜS DU SOL', genre: 'Alternative Dance', origin: 'Sídney, Australia', signatureWork: 'Solace · Bloom' },
    { name: 'Peggy Gou', genre: 'House / Acid', origin: 'Seúl / Berlín', signatureWork: 'I Hear You' },
  ],
  'Pop, Rock & Jazz Clásico': [
    { name: 'Billie Eilish', genre: 'Alt-Pop Minimalista', origin: 'Los Ángeles, CA', signatureWork: 'HIT ME HARD AND SOFT' },
    { name: 'Charli xcx', genre: 'Club Pop / Hyperpop', origin: 'Cambridge, UK', signatureWork: 'BRAT · how i’m feeling now' },
    { name: 'Caroline Polachek', genre: 'Art Pop', origin: 'Nueva York, NY', signatureWork: 'Desire, I Want to Turn Into You' },
    { name: 'FKA twigs', genre: 'Avant-Pop / Electronic R&B', origin: 'Cheltenham, UK', signatureWork: 'MAGDALENE · LP1' },
    { name: 'James Blake', genre: 'Post-Dubstep / Chamber Soul', origin: 'Londres, UK', signatureWork: 'Overgrown · Friends That Break Your Heart' },
    { name: 'Lorde', genre: 'Art Pop', origin: 'Auckland, Nueva Zelanda', signatureWork: 'Melodrama · Pure Heroine' },
    { name: 'Dua Lipa', genre: 'Nu-Disco / Dance-Pop', origin: 'Londres, UK', signatureWork: 'Future Nostalgia' },
    { name: 'Beyoncé', genre: 'R&B / House / Country', origin: 'Houston, TX', signatureWork: 'RENAISSANCE · Lemonade' },
    { name: 'Michael Jackson', genre: 'Pop / Funk / R&B', origin: 'Gary, IN', signatureWork: 'Thriller · Off the Wall' },
    { name: 'Prince', genre: 'Minneapolis Funk / Rock', origin: 'Minneapolis, MN', signatureWork: 'Purple Rain · Sign o’ the Times' },
    { name: 'David Bowie', genre: 'Art Rock / Glam', origin: 'Londres, UK', signatureWork: 'The Rise and Fall of Ziggy Stardust · Low' },
    { name: 'Pink Floyd', genre: 'Progressive Rock', origin: 'Londres, UK', signatureWork: 'The Dark Side of the Moon · Wish You Were Here' },
    { name: 'Fleetwood Mac', genre: 'Soft Rock', origin: 'Londres / LA', signatureWork: 'Rumours' },
    { name: 'The Cure', genre: 'Gothic Rock / Post-Punk', origin: 'Crawley, UK', signatureWork: 'Disintegration · Songs of a Lost World' },
    { name: 'Deftones', genre: 'Alternative Metal / Shoegaze', origin: 'Sacramento, CA', signatureWork: 'White Pony · Diamond Eyes' },
    { name: 'Miles Davis', genre: 'Modal Jazz / Fusion', origin: 'Alton, IL', signatureWork: 'Kind of Blue · Bitches Brew' },
    { name: 'John Coltrane', genre: 'Avant-Garde / Spiritual Jazz', origin: 'Hamlet, NC', signatureWork: 'A Love Supreme · Giant Steps' },
    { name: 'Nina Simone', genre: 'Soul Jazz / Classical', origin: 'Tryon, NC', signatureWork: 'Pastel Blues · I Put a Spell on You' },
    { name: 'Ryuichi Sakamoto', genre: 'Ambient / Modern Classical', origin: 'Tokio, Japón', signatureWork: 'async · Merry Christmas Mr. Lawrence' },
    { name: 'Kamasi Washington', genre: 'Spiritual Jazz Contemporáneo', origin: 'Los Ángeles, CA', signatureWork: 'The Epic · Heaven and Earth' },
  ],
};

interface Props {
  onSelectArtist?: (name: string) => void;
  onSearch?: (name: string) => void;
  onSelect?: (artist: CuratedArtistProfile) => void;
}

export function ArtistExplore({ onSelectArtist, onSearch, onSelect }: Props) {
  const categories = useMemo(() => ['Todos', ...Object.keys(EXTENSIVE_CATALOG)], []);
  const [category, setCategory] = useState('Todos');
  const [filter, setFilter] = useState('');

  const handleArtistClick = (name: string) => {
    const matchedCurated = ARTISTS_LIST.find(
      (a) => a.displayName.toLowerCase() === name.toLowerCase() || a.slug === name.toLowerCase(),
    );
    if (matchedCurated && onSelect) {
      onSelect(matchedCurated);
      return;
    }
    if (onSelectArtist) {
      onSelectArtist(name);
      return;
    }
    if (onSearch) {
      onSearch(name);
    }
  };

  const visibleEntries = useMemo(() => {
    const pool =
      category === 'Todos'
        ? Object.entries(EXTENSIVE_CATALOG).flatMap(([cat, list]) => list.map((item) => ({ ...item, category: cat })))
        : (EXTENSIVE_CATALOG[category] ?? []).map((item) => ({ ...item, category }));

    const q = filter.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.genre.toLowerCase().includes(q) ||
        item.origin.toLowerCase().includes(q) ||
        item.signatureWork.toLowerCase().includes(q),
    );
  }, [category, filter]);

  return (
    <section className="artist-explore" aria-label="Catálogo extenso de artistas">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <span className="eyebrow">Catálogo Editorial Extenso · {visibleEntries.length} artistas en vista</span>
          <h2>Explora más de 130 perfiles o abre cualquier artista al instante.</h2>
          <p style={{ maxWidth: 740 }}>
            Selecciona uno de los perfiles destacados con discografía curada o recorre el directorio por escena musical.
            Cada artista despliega su biografía, obras clave, métricas y recomendaciones de{' '}
            <strong style={{ color: '#ead3af' }}>05. Descubrimiento inteligente</strong> en Moodm v15.13.9 PULSE.
          </p>
        </div>
      </div>

      {/* Featured Artists with Curated Portraits */}
      <div className="artist-explore-featured">
        {ARTISTS_LIST.map((artist) => (
          <button
            key={artist.slug}
            type="button"
            onClick={() => {
              if (onSelect) {
                onSelect(artist);
              } else {
                handleArtistClick(artist.displayName);
              }
            }}
          >
            <img
              src={artist.avatar}
              alt={artist.displayName}
              loading="lazy"
              onError={(e) => {
                e.currentTarget.src = '/images/rocky-editorial.jpg';
              }}
            />
            <strong style={{ display: 'block', fontSize: 16, color: '#f7f4ee' }}>{artist.displayName}</strong>
            <small style={{ color: '#a5a8ad' }}>{artist.category}</small>
          </button>
        ))}
      </div>

      {/* Category Filter Tabs + Instant Filter */}
      <div className="artist-filter-tabs" role="tablist" aria-label="Filtrar catálogo por escena musical">
        {categories.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filtrar este catálogo por artista, género, ciudad o álbum..."
          aria-label="Filtrar catálogo de artistas"
        />
      </div>

      {/* Extensive Browsable Directory Cards */}
      <div className="artist-explore-names">
        {visibleEntries.map((entry) => (
          <button key={entry.name} type="button" onClick={() => handleArtistClick(entry.name)}>
            <span
              style={{
                display: 'inline-block',
                fontSize: 10,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#ead3af',
                marginBottom: 6,
              }}
            >
              {entry.genre}
            </span>
            <strong style={{ display: 'block', fontSize: 18, color: '#f7f4ee' }}>{entry.name}</strong>
            <small style={{ color: '#b4b7bd' }}>{entry.signatureWork}</small>
            <small style={{ color: '#7e828a', marginTop: 6 }}>{entry.origin} · Abrir perfil →</small>
          </button>
        ))}
      </div>
    </section>
  );
}

export default ArtistExplore;
