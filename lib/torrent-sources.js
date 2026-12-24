'use strict';

/*
 * Legal torrent sources curated for Satrine.
 *
 * Policy: this list contains only official open-source projects, public-domain /
 * Creative Commons media, and research-data sources. It does not include piracy
 * sites or sites that mainly index copyrighted material.
 *
 * All featured torrent URLs below were checked on 2026-12-20 (UTC): every URL
 * answered with HTTP 200 and an application/x-bittorrent payload.
 * Seeders change over time; a torrent can be slow or stall if no peers are online.
 * The downloader also accepts any legal magnet link or .torrent file the user adds.
 */

const SOURCES_CHECKED_AT = '2026-12-20';

const LEGAL_SOURCES = [
  {
    id: 'ubuntu',
    name: 'Ubuntu',
    url: 'https://ubuntu.com/download/alternative-downloads',
    category: 'Linux',
    description: 'Official Ubuntu Desktop and Server torrent files from Canonical.',
  },
  {
    id: 'debian',
    name: 'Debian',
    url: 'https://www.debian.org/CD/torrent-cd/',
    category: 'Linux',
    description: 'Official Debian installer and live image torrents.',
  },
  {
    id: 'linuxmint',
    name: 'Linux Mint',
    url: 'https://linuxmint.com/download.php',
    category: 'Linux',
    description: 'Official Linux Mint Cinnamon, MATE and Xfce torrents.',
  },
  {
    id: 'fedora',
    name: 'Fedora',
    url: 'https://torrents.fedoraproject.org/',
    category: 'Linux',
    description: 'Official Fedora Workstation, Server and spin torrents.',
  },
  {
    id: 'arch',
    name: 'Arch Linux',
    url: 'https://archlinux.org/download/',
    category: 'Linux',
    description: 'Current monthly Arch Linux ISO, with a magnet link and torrent.',
  },
  {
    id: 'internet-archive',
    name: 'Internet Archive',
    url: 'https://archive.org/',
    category: 'Media',
    description: 'Public-domain and Creative Commons films, audio, books and data.',
  },
  {
    id: 'blender-studio',
    name: 'Blender Studio',
    url: 'https://studio.blender.org/films/',
    category: 'Media',
    description: 'Open movies made with Blender under Creative Commons licences.',
  },
  {
    id: 'academic-torrents',
    name: 'Academic Torrents',
    url: 'https://academictorrents.com/',
    category: 'Research',
    description: 'Research datasets shared by researchers and institutions.',
  },
  {
    id: 'fosstorrents',
    name: 'FOSS Torrents',
    url: 'https://fosstorrents.com/',
    category: 'Software',
    description: 'Directory of official free and open-source software torrents.',
  },
  {
    id: 'linuxtracker',
    name: 'LinuxTracker',
    url: 'https://linuxtracker.org/',
    category: 'Linux',
    description: 'Community tracker for Linux distribution torrents.',
  },
];

// Each item is a legal, verified torrent. `torrentUrl` returns a real .torrent file.
const FEATURED_TORRENTS = [
  {
    id: 'ubuntu-24.04-desktop',
    name: 'Ubuntu 24.04.5.1 LTS Desktop (amd64)',
    source: 'Ubuntu',
    category: 'Linux',
    license: 'Free and open source',
    note: 'Long-term support desktop ISO.',
    pageUrl: 'https://releases.ubuntu.com/24.04/',
    torrentUrl: 'https://releases.ubuntu.com/24.04/ubuntu-24.04.5.1-desktop-amd64.iso.torrent',
  },
  {
    id: 'ubuntu-24.04-server',
    name: 'Ubuntu 24.04.5 LTS Server (amd64)',
    source: 'Ubuntu',
    category: 'Linux',
    license: 'Free and open source',
    note: 'Long-term support server ISO.',
    pageUrl: 'https://releases.ubuntu.com/24.04/',
    torrentUrl: 'https://releases.ubuntu.com/24.04/ubuntu-24.04.5-live-server-amd64.iso.torrent',
  },
  {
    id: 'debian-13-netinst',
    name: 'Debian 13.8 netinst (amd64)',
    source: 'Debian',
    category: 'Linux',
    license: 'Free and open source',
    note: 'Small network installer for Debian.',
    pageUrl: 'https://www.debian.org/CD/torrent-cd/',
    torrentUrl: 'https://cdimage.debian.org/debian-cd/current/amd64/bt-cd/debian-13.8.0-amd64-netinst.iso.torrent',
  },
  {
    id: 'linuxmint-27-cinnamon',
    name: 'Linux Mint 27 "Adrien" Cinnamon (64-bit)',
    source: 'Linux Mint',
    category: 'Linux',
    license: 'Free and open source',
    note: 'Long-term support release from December 2026.',
    pageUrl: 'https://linuxmint.com/download.php',
    torrentUrl: 'https://linuxmint.com/torrents/linuxmint-27-cinnamon-64bit.iso.torrent',
  },
  {
    id: 'arch-2026.12.01',
    name: 'Arch Linux 2026.12.01 (x86_64)',
    source: 'Arch Linux',
    category: 'Linux',
    license: 'Free and open source',
    note: 'Current monthly ISO. Needs DHT or working trackers to find peers.',
    pageUrl: 'https://archlinux.org/download/',
    torrentUrl: 'https://archlinux.org/releng/releases/2026.12.01/torrent/',
  },
  {
    id: 'archive-big-buck-bunny',
    name: 'Big Buck Bunny (2008, Blender Foundation)',
    source: 'Internet Archive',
    category: 'Open movie',
    license: 'Creative Commons Attribution 3.0',
    note: 'Animated short film.',
    pageUrl: 'https://archive.org/details/BigBuckBunny_124',
    torrentUrl: 'https://archive.org/download/BigBuckBunny_124/BigBuckBunny_124_archive.torrent',
  },
  {
    id: 'archive-sintel',
    name: 'Sintel (2010, Blender Foundation)',
    source: 'Internet Archive',
    category: 'Open movie',
    license: 'Creative Commons Attribution 3.0',
    note: 'Animated fantasy short film.',
    pageUrl: 'https://archive.org/details/Sintel',
    torrentUrl: 'https://archive.org/download/Sintel/Sintel_archive.torrent',
  },
  {
    id: 'archive-elephants-dream',
    name: 'Elephants Dream (2006, Blender Foundation)',
    source: 'Internet Archive',
    category: 'Open movie',
    license: 'Creative Commons Attribution 3.0 US',
    note: 'The first open movie made with Blender.',
    pageUrl: 'https://archive.org/details/ElephantsDream',
    torrentUrl: 'https://archive.org/download/ElephantsDream/ElephantsDream_archive.torrent',
  },
  {
    id: 'archive-public-domain-movies',
    name: 'Public Domain Movies collection',
    source: 'Internet Archive',
    category: 'Public domain',
    license: 'Public Domain Mark 1.0',
    note: 'A collection of public-domain films. Large, many files.',
    pageUrl: 'https://archive.org/details/publicmovies212',
    torrentUrl: 'https://archive.org/download/publicmovies212/publicmovies212_archive.torrent',
  },
];

module.exports = {
  SOURCES_CHECKED_AT,
  LEGAL_SOURCES,
  FEATURED_TORRENTS,
};
