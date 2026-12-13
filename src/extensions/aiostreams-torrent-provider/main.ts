import {
  AIOStreamsAPI,
  parseManifestUrl,
  ParsedId,
} from '../../lib/aiostreams';
import {
  applyPreferredMapping,
  createParsedIdFromSmartSearch,
  formatIdForSearch,
  PreferredSearchId,
} from '../../lib/provider/anime-id';
import {
  toAnimeTorrent,
  ResultFormat,
} from '../../lib/provider/torrent-mapper';
import {
  unwrapSeanimeMediaId,
  tryDecodeStremioLocalId,
} from '../../lib/stremio-id';

class Provider {
  // aiostreamsBaseUrl = "{{baseUrl}}";
  // aiostreamsUuid = "{{uuid}}";
  // aiostreamsPassword = "{{password}}";
  aiostreamsManifestUrl = '{{manifestUrl}}';

  searchId = '{{searchId}}';
  resultFormat = '{{resultFormat}}';

  getSettings(): AnimeProviderSettings {
    return {
      canSmartSearch: true,
      smartSearchFilters: ['episodeNumber'],
      supportsAdult: true,
      type: 'special',
    };
  }

  async search(_opts: AnimeSearchOptions): Promise<AnimeTorrent[]> {
    return [];
  }

  async smartSearch(opts: AnimeSmartSearchOptions): Promise<AnimeTorrent[]> {
    const { baseUrl, uuid, encryptedPassword, variants } = parseManifestUrl(
      this.aiostreamsManifestUrl
    );
    const aiostreams = new AIOStreamsAPI(
      baseUrl,
      uuid,
      encryptedPassword,
      variants
    );

    let id: ParsedId | null = null;

    const localId = unwrapSeanimeMediaId(opts.media.id);
    const decoded = tryDecodeStremioLocalId(localId);
    if (decoded) {
      id = {
        type: 'stremioId',
        value: decoded.stremioId,
        episode: decoded.metaType !== 'movie' ? opts.episodeNumber : undefined,
      };
    }

    if (!id) {
      id = createParsedIdFromSmartSearch(opts);
    }

    if (!id) {
      console.warn('No valid media ID for smart search', opts);
      return [];
    }

    if (id.type !== 'stremioId') {
      const animeEntry = await aiostreams.anime(id.type, id.value);
      if (animeEntry) {
        applyPreferredMapping(
          id,
          animeEntry,
          $getUserPreference('searchId') as PreferredSearchId
        );
      }
    }

    const { format, episodeCount } = opts.media;
    // Databases list a one-off that belongs to no season as a movie.
    const isMovie =
      format === 'MOVIE' ||
      (format !== 'TV' && episodeCount === 1 && id.season === undefined);
    const response = await aiostreams.search(
      isMovie ? 'movie' : 'series',
      formatIdForSearch(id),
      isMovie ? undefined : id.season,
      isMovie ? undefined : id.episode
    );

    return response.results
      .map((item) =>
        toAnimeTorrent(item, $getUserPreference('resultFormat') as ResultFormat)
      )
      .filter((torrent) => torrent.infoHash);
  }

  async getTorrentInfoHash(torrent: AnimeTorrent): Promise<string> {
    return torrent.infoHash || '';
  }

  async getTorrentMagnetLink(torrent: AnimeTorrent): Promise<string> {
    return torrent.magnetLink || '';
  }

  async getLatest(): Promise<AnimeTorrent[]> {
    return [];
  }
}

(globalThis as { Provider?: typeof Provider }).Provider = Provider;
