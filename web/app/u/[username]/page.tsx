import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalUserProfile } from '@/components/ExternalUserProfile';

const KNOWN_USERS = ['moodm', 'oficial'];

export function generateStaticParams() {
  return KNOWN_USERS.map((username) => ({ username }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  return {
    title: `@${username} · Perfil Musical · Moodm v15.13.9 PULSE`,
    description: `Perfil público y medallas 3D de @${username} en Moodm.`,
  };
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  if (!KNOWN_USERS.includes(username.toLowerCase())) notFound();
  return <ExternalUserProfile defaultUser={username} />;
}
