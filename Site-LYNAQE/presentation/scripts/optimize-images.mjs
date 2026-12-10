// Génère des WebP optimisés (grand + petit) depuis les photos du site institutionnel.
// Les originaux (../assets/img) ne sont JAMAIS modifiés. Usage : npm run images
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.resolve(here, '../../assets/img')
const OUT = path.resolve(here, '../public/img')
await mkdir(OUT, { recursive: true })

// [fichier source, nom de sortie]
const photos = [
  ['apercu.jpg', 'apercu'],
  ['campus.jpg', 'campus'],
  ['campage.jpeg', 'campage'],
  ['levée des couleur.webp', 'levee-couleurs'],
  ['défilants 2.jpeg', 'defilants'],
  ['défilé 4 avril 2026 kaffrine.jpeg', 'defile-4-avril'],
  ['l\'arrivée des secondes.jpeg', 'arrivee-secondes'],
  ['visite du ministère.jpeg', 'visite-ministere'],
  ['lecon de vie.jpg', 'lecon-de-vie'],
  ['nos élèves.jpeg', 'nos-eleves'],
  ['encardrants.jpeg', 'encadrants'],
  ['interclasse equipe 1.jpg', 'interclasse'],
  ['equipe robotique.png', 'robotique'],
  ['visite des mamans.jpeg', 'visite-mamans'],
  ['rendonnée.jpeg', 'randonnee'],
  ['S1A+S1B.jpeg', 'sport-s1'],
  ['dons.jpg', 'dons'],
  ['2nde S0A 2025.jpg', 'seconde-2025'],
]
for (const [file, name] of photos) {
  const input = path.join(SRC, file)
  for (const [suffix, width, quality] of [['lg', 1800, 72], ['sm', 800, 70]]) {
    const info = await sharp(input).rotate().resize({ width, withoutEnlargement: true })
      .webp({ quality }).toFile(path.join(OUT, `${name}-${suffix}.webp`))
    console.log(`${name}-${suffix}.webp  ${(info.size / 1024).toFixed(0)} Ko`)
  }
}

// Logos : on garde la transparence/netteté (PNG→WebP sans perte raisonnable)
const logos = [
  ['cropped_circle_image (2).png', 'logo-lynaqe', 640],
  ['logo-ministere-education.png', 'logo-ministere', 320],
  ['logo-forces-armees-senegal.png', 'logo-armees', 320],
]
for (const [file, name, width] of logos) {
  const info = await sharp(path.join(SRC, file)).resize({ width, withoutEnlargement: true })
    .webp({ quality: 90 }).toFile(path.join(OUT, `${name}.webp`))
  console.log(`${name}.webp  ${(info.size / 1024).toFixed(0)} Ko`)
}
