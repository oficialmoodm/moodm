import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import { isOwnerAccount } from './ownerAccess';

export const PROFILE_STORAGE_KEY = 'moodm.profile.v74';

export type ProfileCustomization = {
  displayName: string;
  username: string;
  bio: string;
  location: string;
  favoriteGenre: string;
  roleBadge: string;
  accentColor: string;
  avatarData: string;
  bannerData: string;
  avatarFrame?: string;
};

export const AVATAR_FRAMES = [
  { id: '', name: 'Sin marco', src: '' },
  // Edición Medallas Moodm (6)
  { id: 'vinilo-oro', name: 'Cobre Estudio', src: './media/frames/marco-vinilo-oro.png' },
  { id: 'rubi-estudio', name: 'Rubí Mō', src: './media/frames/marco-rubi-estudio.png' },
  { id: 'prisma-cristal', name: 'Obsidiana Piano', src: './media/frames/marco-prisma-cristal.png' },
  { id: 'eclipse-ambar', name: 'Oro Champán', src: './media/frames/marco-eclipse-ambar.png' },
  { id: 'corona-platino', name: 'Titanio & Plata', src: './media/frames/marco-corona-platino.png' },
  { id: 'pulso-neon', name: 'Marfil & Cobre', src: './media/frames/marco-pulso-neon.png' },
  // Colección Clásica Blender 3D (6)
  { id: 'vinilo-clasico', name: 'Vinilo Clásico', src: './media/frames/marco-07-vinilo-clasico.png' },
  { id: 'prisma-aurora', name: 'Prisma Aurora', src: './media/frames/marco-08-prisma-aurora.png' },
  { id: 'rubi-relojeria', name: 'Rubí Relojería', src: './media/frames/marco-09-rubi-relojeria.png' },
  { id: 'pulso-neon-v1', name: 'Pulso Neón', src: './media/frames/marco-10-pulso-neon.png' },
  { id: 'corona-perlas', name: 'Corona Perlas', src: './media/frames/marco-11-corona-perlas.png' },
  { id: 'eclipse-solar', name: 'Eclipse Solar', src: './media/frames/marco-12-eclipse-solar.png' },
  // 20 Nuevos Marcos de Estudio & Medallas (20)
  { id: 'esmeralda-laca', name: 'Esmeralda Laca', src: './media/frames/marco-13-esmeralda-laca.png' },
  { id: 'zafiro-noche', name: 'Zafiro Noche', src: './media/frames/marco-14-zafiro-noche.png' },
  { id: 'amatista-humo', name: 'Amatista Humo', src: './media/frames/marco-15-amatista-humo.png' },
  { id: 'bronce-antiguo', name: 'Bronce Antiguo', src: './media/frames/marco-16-bronce-antiguo.png' },
  { id: 'salvia-estudio', name: 'Salvia Estudio', src: './media/frames/marco-17-salvia-estudio.png' },
  { id: 'rosa-polvo', name: 'Rosa Polvo', src: './media/frames/marco-18-rosa-polvo.png' },
  { id: 'cobalto-espejo', name: 'Cobalto Espejo', src: './media/frames/marco-19-cobalto-espejo.png' },
  { id: 'grafito-surco', name: 'Grafito Surco', src: './media/frames/marco-20-grafito-surco.png' },
  { id: 'perla-nacar', name: 'Perla Nácar', src: './media/frames/marco-21-perla-nacar.png' },
  { id: 'terracota-mo', name: 'Terracota Mō', src: './media/frames/marco-22-terracota-mo.png' },
  { id: 'onix-oro', name: 'Ónix & Oro', src: './media/frames/marco-23-onix-oro.png' },
  { id: 'acero-cepillado', name: 'Acero Cepillado', src: './media/frames/marco-24-acero-cepillado.png' },
  { id: 'vino-borgona', name: 'Vino Borgoña', src: './media/frames/marco-25-vino-borgona.png' },
  { id: 'petroleo-oro', name: 'Petróleo & Oro', src: './media/frames/marco-26-petroleo-oro.png' },
  { id: 'alabastro-plata', name: 'Alabastro Plata', src: './media/frames/marco-27-alabastro-plata.png' },
  { id: 'laton-vintage', name: 'Latón Vintage', src: './media/frames/marco-28-laton-vintage.png' },
  { id: 'hielo-artico', name: 'Hielo Ártico', src: './media/frames/marco-29-hielo-artico.png' },
  { id: 'obsidiana-rubi', name: 'Obsidiana Rubí', src: './media/frames/marco-30-obsidiana-rubi.png' },
  { id: 'cromo-pulso', name: 'Cromo Pulso', src: './media/frames/marco-31-cromo-pulso.png' },
  { id: 'eclipse-lunar', name: 'Eclipse Lunar', src: './media/frames/marco-32-eclipse-lunar.png' },
] as const;

export function getAvatarFrameSrc(frameId?: string | null): string | null {
  if (!frameId) return null;
  const found = AVATAR_FRAMES.find((f) => f.id === frameId);
  return found?.src || null;
}

export const profileRoles = [
  'Melómano',
  'Explorador Ecléctico',
  'Audiófilo Nocturno',
  'Coleccionista de Vinilos',
  'Curador Musical',
  'Oyente Devoto',
  'Buscador de Novedades',
] as const;

export const profilePalette = [
  ['Salvia', '#b3c5b9'],
  ['Pizarra', '#adbfce'],
  ['Arcilla', '#c8b3ad'],
  ['Lavanda', '#bdb5ce'],
  ['Rosa polvo', '#c9afb9'],
  ['Perla', '#c6c9c7'],
] as const;

type ProfileFallback = {
  id?: string | null;
  displayName?: string | null;
  username?: string | null;
  email?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
};

export function profileStorageKey(userId?: string | null): string {
  const clean = typeof userId === 'string' ? userId.trim().replace(/[^a-zA-Z0-9._-]/g, '_') : '';
  return clean ? `${PROFILE_STORAGE_KEY}.${clean}` : PROFILE_STORAGE_KEY;
}

export function loadProfileCustomization(user?: ProfileFallback | null): ProfileCustomization {
  const derivedUsername =
    user?.username || (user?.email ? user.email.split('@')[0].replace(/[^a-zA-Z0-9_.]/g, '') : 'estudio');
  const fallback: ProfileCustomization = {
    displayName: user?.displayName || 'Tu perfil',
    username: derivedUsername || 'estudio',
    bio: user?.bio || '',
    location: '',
    favoriteGenre: '',
    roleBadge: 'Melómano',
    accentColor: '#b3c5b9',
    avatarData: user?.avatarUrl || '',
    bannerData: '',
    avatarFrame: '',
  };
  try {
    const scopedKey = profileStorageKey(user?.id);
    let stored = localStorage.getItem(scopedKey);
    if (!stored && (!user?.id || isOwnerAccount(user))) {
      stored = localStorage.getItem(PROFILE_STORAGE_KEY);
    }
    if (!stored) return fallback;
    const parsed = JSON.parse(stored);
    return {
      ...fallback,
      ...parsed,
      username: parsed?.username || fallback.username,
    };
  } catch {
    return fallback;
  }
}

export function persistProfileCustomization(value: ProfileCustomization, userId?: string | null) {
  localStorage.setItem(profileStorageKey(userId), JSON.stringify(value));
}

async function prepareImage(file: File, kind: 'avatar' | 'banner') {
  const maximum = kind === 'avatar' ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
  if (!file.type.startsWith('image/')) throw new Error('Selecciona un archivo de imagen.');
  if (file.size > maximum) throw new Error(kind === 'avatar' ? 'La foto no puede superar 5 MB.' : 'El banner no puede superar 10 MB.');
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('No se pudo procesar la imagen.'));
    element.src = source;
  });
  const targetWidth = kind === 'avatar' ? 640 : 1800;
  const targetHeight = kind === 'avatar' ? 640 : 560;
  const scale = Math.max(targetWidth / image.width, targetHeight / image.height);
  const sourceWidth = targetWidth / scale;
  const sourceHeight = targetHeight / scale;
  const sourceX = (image.width - sourceWidth) / 2;
  const sourceY = (image.height - sourceHeight) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo preparar la imagen.');
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL('image/jpeg', kind === 'avatar' ? 0.88 : 0.84);
}

type EditorProps = {
  value: ProfileCustomization;
  onChange: (value: ProfileCustomization) => void;
  onSave: () => void;
  onCancel: () => void;
};

export function ProfileCustomizationEditor({ value, onChange, onSave, onCancel }: EditorProps) {
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const update = <K extends keyof ProfileCustomization>(field: K, next: ProfileCustomization[K]) =>
    onChange({ ...value, [field]: next });
  const selectImage = async (event: ChangeEvent<HTMLInputElement>, kind: 'avatar' | 'banner') => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setError('');
      update(kind === 'avatar' ? 'avatarData' : 'bannerData', await prepareImage(file, kind));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo preparar la imagen.');
    }
  };

  return (
    <section className="moodm-card profile-v74-editor" aria-label="Personalizar perfil">
      <header>
        <div><small>TU IDENTIDAD MUSICAL</small><h2>Haz tuyo el perfil</h2></div>
        <div className="profile-v74-editor-actions"><button onClick={onCancel}>Cancelar</button><button className="profile-v74-save" onClick={onSave}>Guardar cambios</button></div>
      </header>
      <div className="profile-v74-form-grid">
        <div className="profile-v74-fields">
          <label>Nombre en pantalla<input maxLength={50} value={value.displayName} onChange={event => update('displayName', event.target.value)} /></label>
          <label>Nombre de usuario<div className="profile-v74-username"><span>@</span><input maxLength={32} value={value.username} onChange={event => update('username', event.target.value.replace(/[^a-zA-Z0-9_.]/g, ''))} /></div></label>
          <label>Biografía musical<textarea maxLength={160} rows={3} value={value.bio} onChange={event => update('bio', event.target.value)} /><small>{value.bio.length}/160</small></label>
          <label>Ciudad o país<input maxLength={60} value={value.location} onChange={event => update('location', event.target.value)} /></label>
          <label>Género musical de insignia<input maxLength={40} value={value.favoriteGenre} onChange={event => update('favoriteGenre', event.target.value)} placeholder="Ej. R&B, indie, regional…" /></label>
          <label>Insignia de perfil<select value={value.roleBadge} onChange={event => update('roleBadge', event.target.value)}>{profileRoles.map(role => <option key={role}>{role}</option>)}</select></label>
        </div>
        <div className="profile-v74-media">
          <div><strong>Foto de perfil</strong><p>Imagen cuadrada · máximo 5 MB</p><button onClick={() => avatarInput.current?.click()}>Elegir foto</button><input ref={avatarInput} hidden type="file" accept="image/*" onChange={event => void selectImage(event, 'avatar')} /></div>
          <div><strong>Banner</strong><p>Imagen horizontal · máximo 10 MB</p><button onClick={() => bannerInput.current?.click()}>Elegir banner</button>{value.bannerData && <button onClick={() => update('bannerData', '')}>Quitar banner</button>}<input ref={bannerInput} hidden type="file" accept="image/*" onChange={event => void selectImage(event, 'banner')} /></div>
          <fieldset><legend>Color del perfil</legend><div className="profile-v74-palette">{profilePalette.map(([name, color]) => <button key={color} type="button" title={name} aria-label={name} aria-pressed={value.accentColor === color} style={{ '--profile-swatch': color } as CSSProperties} onClick={() => update('accentColor', color)} />)}</div></fieldset>
          <fieldset>
            <legend>Marco de foto de perfil · {AVATAR_FRAMES.length - 1} diseños Blender 3D</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 10, marginTop: 8, maxHeight: 280, overflowY: 'auto', paddingRight: 4 }}>
              {AVATAR_FRAMES.map((frame) => {
                const selected = (value.avatarFrame || '') === frame.id;
                return (
                  <button
                    key={frame.id || 'none'}
                    type="button"
                    aria-label={`Marco: ${frame.name}`}
                    aria-pressed={selected}
                    onClick={() => update('avatarFrame', frame.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                      padding: '10px 6px',
                      borderRadius: 14,
                      border: selected ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.14)',
                      background: selected ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.04)',
                      color: '#f4f2ee',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ position: 'relative', width: 54, height: 54, display: 'grid', placeItems: 'center' }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          overflow: 'hidden',
                          background: 'rgba(255,255,255,0.12)',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 13,
                          fontWeight: 700,
                        }}
                      >
                        {value.avatarData ? (
                          <img src={value.avatarData} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          (value.displayName || 'M').slice(0, 1).toUpperCase()
                        )}
                      </div>
                      {frame.src && (
                        <img
                          src={frame.src}
                          alt=""
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'contain',
                            pointerEvents: 'none',
                            transform: 'scale(1.1)',
                          }}
                        />
                      )}
                    </div>
                    <span style={{ fontSize: 10.5, fontWeight: selected ? 700 : 500, textAlign: 'center', lineHeight: 1.2 }}>
                      {frame.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      </div>
      {error && <p className="profile-v74-error" role="status">{error}</p>}
    </section>
  );
}
