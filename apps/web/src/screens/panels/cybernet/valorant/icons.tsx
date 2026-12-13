import { VAL_AGENTS } from '@cozy/game-data';
import type { ValAbilitySlot, ValAgentId, ValShieldId, ValWeaponId } from '@cozy/game-data';
import { useId } from 'react';

export type ValWeaponSilhouetteId = ValWeaponId | 'headhunter' | 'tour_de_force';

export interface WeaponSilhouetteSvgProps {
  weapon: ValWeaponSilhouetteId;
  className?: string;
  width?: number;
  height?: number;
  color?: string;
}

/**
 * 18 distinct right-facing Riot VALORANT tactical weapon silhouettes
 * plus Chamber's signature golden Headhunter pistol & Tour De Force sniper.
 * Uses evenodd cutouts so details stay crisp over any HUD, Buy Menu, or Kill Feed background.
 */
export function WeaponSilhouetteSvg({
  weapon,
  className,
  width = 96,
  height = 34,
  color = 'currentColor',
}: WeaponSilhouetteSvgProps) {
  const renderWeapon = () => {
    switch (weapon) {
      case 'knife':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Sleek curved tactical combat dagger with pommel ring & fuller cutout */}
            <path d="M16 25 C12 25 10 21 13 18 C16 15 21 17 22 20 L40 19 L43 13 L48 14 L46 19 C64 17 85 13 108 11 C99 20 84 25 63 26 L45 25 L43 30 L38 29 L40 24 L22 25 C20 26 18 26 16 25 Z M16.5 20.5 A2.2 2.2 0 1 0 16.5 24.9 A2.2 2.2 0 1 0 16.5 20.5 Z M54 20.5 L86 16.5 L82 19.5 L53 22 Z" />
          </g>
        );

      case 'classic':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Compact semi-auto tactical pistol: angled slide, rail, trigger guard & sloped grip */}
            <path d="M35 12 L40 9 L87 9 L89 12 L90 17 L85 18 L84 21 L66 21 L63 27 L52 27 L48 36 L34 36 L38 22 L34 18 Z M64 11 L74 11 L74 13.5 L64 13.5 Z M54 21.5 L62 21.5 L60.5 25 L53 25 Z" />
            <rect x="85" y="7" width="3" height="2" />
            <rect x="39" y="7.5" width="3.5" height="1.8" />
          </g>
        );

      case 'shorty':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Stubby double-barrel sawed-off shotgun with curved pistol grip & twin barrels */}
            <path d="M22 33 C24 25 30 20 38 19 L42 13 L56 12 L93 12 L93 17 L59 17 L59 18.2 L93 18.2 L93 22.5 L61 22.5 L56 26 L46 26 L43 23 L37 25 L34 34 Z M45 22 L53 22 L52 24.5 L45 24.5 Z" />
            {/* Ribbed under-forend grip */}
            <rect x="65" y="23" width="19" height="4.5" rx="1.2" />
          </g>
        );

      case 'frenzy':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Compact auto-pistol with high boxy slide, muzzle comp & extended stick magazine */}
            <path d="M34 10 L39 8 L85 8 L87 10 L93 10 L93 15 L86 15 L85 18 L66 18 L64 24 L53 24 L50 32 L39 32 L42 20 L35 17 Z M54 19 L62 19 L61 22.5 L53.5 22.5 Z M66 10 L75 10 L75 12.5 L66 12.5 Z" />
            {/* Extended angled stick magazine protruding below grip */}
            <polygon points="41,32.5 48.5,32.5 46,40.5 38.5,40.5" />
          </g>
        );

      case 'ghost':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Long sleek silenced pistol with extended suppressor & crisp sight profile */}
            <path d="M22 13 L26 10 L69 10 L71 12 L106 12 L107 13.5 L107 17 L106 18.5 L70 18.5 L69 20.5 L53 20.5 L50 26.5 L39 26.5 L35 36.5 L22 36.5 L26 22 L21 18 Z M41 21 L49 21 L47.5 24.8 L40 24.8 Z M49 12 L59 12 L59 14.2 L49 14.2 Z" />
            <rect x="65" y="8" width="3" height="2" />
            <rect x="26" y="8" width="3" height="2" />
          </g>
        );

      case 'sheriff':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Heavy six-shooter revolver with fluted cylinder, hammer spur & vented heavy barrel */}
            <path d="M23 35 C24 27 28 21 34 19 L31 14 L35 11 L39 13 L45 11 L97 11 L98 13 L98 18.5 L94 20.5 L63 20.5 L59 24 L54 27 L44 27 L41 24 L37 26 L34 36 Z M46 13.5 L59 13.5 L59 21.5 L46 21.5 Z M44 23 L52 23 L51 25.5 L44 25.5 Z M68 12.6 L74 12.6 L74 14 L68 14 Z M78 12.6 L84 12.6 L84 14 L78 14 Z M88 12.6 L93 12.6 L93 14 L88 14 Z" />
            {/* Fluted revolving cylinder detail inside cutout */}
            <rect x="47.5" y="14.5" width="10" height="6" rx="1" />
          </g>
        );

      case 'stinger':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Compact SMG with skeletal wire stock, forward-slanted stick mag & angled foregrip */}
            <path d="M11 13 L33 13 L35 10 L77 10 L80 13 L98 13 L98 17 L83 17 L83 20 L79 20 L83 28 L78 29 L73 20 L65 20 L61 25 L52 25 L49 34 L40 34 L42 22 L33 21 L30 22 L11 22 Z M14 15.5 L31 15.5 L31 19.5 L14 19.5 Z M52 20.5 L59 20.5 L58 23.5 L51.5 23.5 Z" />
            {/* Long slim stick magazine */}
            <polygon points="62,21 68.5,21 71.5,38 65,38" />
            {/* Compact micro reflex sight */}
            <polygon points="48,10 50,7 60,7 62,10" />
          </g>
        );

      case 'spectre':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Suppressed tactical SMG with reflex sight, curved mag & integrated cylindrical silencer */}
            <path d="M10 13 L32 13 L34 10 L76 10 L78 12 L109 12 L110 13.5 L110 18 L109 19.5 L78 19.5 L76 21.5 L61 21.5 L58 26.5 L49 26.5 L46 35 L37 35 L39 22.5 L32 21.5 L10 23 Z M13 16 L29 16 L29 20 L13 20 Z M50 22 L57 22 L56 25 L49.5 25 Z" />
            {/* Curved tactical SMG magazine */}
            <path d="M62 22 L69 22 C69.5 28 71 33 73 37 L66.5 38 C64 33 62.5 28 62 22 Z" />
            {/* Top reflex sight housing */}
            <path d="M46 10 L48 6 L59 6 L61 10 Z M50 7.4 L57 7.4 L57 9 L50 9 Z" />
          </g>
        );

      case 'bucky':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Long pump-action shotgun with full stock, long tube & chunky ribbed pump forend */}
            <path d="M7 17 L32 14 L42 12 L109 12 L109 15.5 L68 15.5 L68 17 L105 17 L105 20 L92 20 L92 23.5 L67 23.5 L67 21 L54 21 L50 26 L41 26 L37 22 L28 24 L9 30 L7 28 Z M42 21.5 L49 21.5 L48 24.5 L42 24.5 Z" />
            {/* Ribbed pump forend grooves */}
            <rect x="70" y="18.5" width="2.2" height="4.5" />
            <rect x="74" y="18.5" width="2.2" height="4.5" />
            <rect x="78" y="18.5" width="2.2" height="4.5" />
            <rect x="82" y="18.5" width="2.2" height="4.5" />
            <rect x="86" y="18.5" width="2.2" height="4.5" />
            <rect x="106" y="10" width="2.5" height="2" />
          </g>
        );

      case 'judge':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Tactical automatic shotgun with unmistakable huge drum magazine & vented shroud */}
            <path d="M8 14 L31 13 L35 10 L82 10 L85 12 L108 12 L108 17.5 L103 17.5 L103 20.5 L77 20.5 L75 23 L57 23 L54 26 L46 26 L43 35 L35 35 L37 22 L31 21 L8 25 Z M47 22.5 L53 22.5 L52 24.8 L46.5 24.8 Z M85 13.5 L90 13.5 L90 15.5 L85 15.5 Z M93 13.5 L98 13.5 L98 15.5 L93 15.5 Z" />
            {/* Iconic circular drum magazine */}
            <path d="M67 21.5 A8.5 8.5 0 1 0 67 38.5 A8.5 8.5 0 1 0 67 21.5 Z M67 26.8 A3.2 3.2 0 1 1 67 33.2 A3.2 3.2 0 1 1 67 26.8 Z" />
          </g>
        );

      case 'bulldog':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Bullpup assault rifle: magazine behind pistol grip + elevated carry rail bridge */}
            <path d="M12 13 L33 13 L36 7.5 L75 7.5 L79 13 L99 13 L103 12 L106 12 L106 17 L102 17 L99 16 L90 16 L88 21.5 L67 21.5 L64 26 L56 26 L53 34.5 L45 34.5 L47 22.5 L35 22.5 L32 34 L22 34 L24 22.5 L12 24.5 Z M39 9.8 L72 9.8 L73.5 13 L37.5 13 Z M56 22 L63 22 L62 24.8 L55.5 24.8 Z" />
          </g>
        );

      case 'guardian':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Long precision semi-auto DMR with elongated barrel, slim frame & straight 12-rd mag */}
            <path d="M6 15 L30 13.5 L36 10.5 L74 10.5 L78 13 L112 13 L115 11.5 L117 11.5 L117 16.5 L112 16 L89 16 L87 19.5 L71 19.5 L68 21 L54 21 L51 26 L43 26 L39 34 L31 34 L34 22 L28 21.5 L6 26 Z M44 21.5 L50 21.5 L49 24.5 L43.5 24.5 Z" />
            {/* Short straight precision DMR magazine */}
            <polygon points="60,21 68.5,21 69.5,31 61,31" />
            {/* Low-profile tactical optic */}
            <polygon points="44,10.5 46,6.8 61,6.8 63,10.5" />
          </g>
        );

      case 'phantom':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Sleek suppressed assault rifle: clean lines, low optic & long integrated silencer */}
            <path d="M8 14 L29 13 L34 10 L76 10 L80 12 L113 12 L114.5 13.5 L114.5 17.5 L113 19 L80 19 L77 21 L58 21 L55 26 L46 26 L43 35 L34 35 L37 22 L29 21 L8 25 Z M11 17 L26 17 L26 20 L11 20 Z M47 21.5 L54 21.5 L53 24.5 L46.5 24.5 Z" />
            {/* Sleek forward-angled curved rifle magazine */}
            <path d="M61 21.5 L69 21.5 C70 27.5 72 32.5 74.5 36.5 L67 37.5 C64 33 62 27.5 61 21.5 Z" />
            {/* Futuristic low-profile top optic */}
            <polygon points="44,10 47,6.5 62,6.5 64,10" />
          </g>
        );

      case 'vandal':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Iconic AK-inspired heavy rifle: skeletal stock, stepped receiver, banana mag & front sight post */}
            <path d="M7 15 L29 14 L34 10.5 L68 10.5 L72 12.5 L88 12.5 L90 14 L106 14 L108 11 L111 11 L111 14 L115 13 L116 17 L109 17.5 L92 17.5 L89 20.5 L67 20.5 L55 21 L52 26 L43 26 L40 35.5 L31 35.5 L34 22 L28 21.5 L7 26.5 Z M11 18 L26 17.5 L26 20.5 L11 22 Z M44 21.5 L51 21.5 L50 24.8 L43.5 24.8 Z" />
            {/* Iconic deeply curved AK banana magazine */}
            <path d="M61 21 L70 21 C71 27.5 74.5 33 79.5 37 L72 39.5 C66 34.5 62 28.5 61 21 Z" />
            {/* Top sight block */}
            <polygon points="43,10.5 45,7.5 57,7.5 59,10.5" />
          </g>
        );

      case 'marshal':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Sleek lever-action scout rifle with slim barrel, mounted scope & signature lever loop */}
            <path d="M5 17 L29 15 L36 13 L74 13 L115 13 L115 16 L76 16 L72 19.5 L54 19.5 L51 27 L36 27 L34 23 L26 24 L6 29 L5 26.5 Z M39 21 L49 21 L47.5 25 L38 25 Z" />
            {/* Slim mounted scout scope with dual rings */}
            <path d="M40 7.5 L44 6.5 L64 6.5 L68 7.5 L68 10.5 L64 11 L44 11 L40 10.5 Z" />
            <rect x="46" y="10.8" width="2.5" height="2.4" />
            <rect x="59" y="10.8" width="2.5" height="2.4" />
          </g>
        );

      case 'operator':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Massive anti-materiel sniper: tall big scope, long barrel, heavy baffled muzzle brake & bipod */}
            <path d="M3 14 L27 14 L32 11.5 L75 11.5 L78 13.5 L108 13.5 L109 11 L117 11 L117 18.5 L109 18.5 L108 16.5 L88 16.5 L86 20 L69 20 L66 21.5 L51 21.5 L48 26.5 L40 26.5 L37 35.5 L29 35.5 L32 22.5 L24 22.5 L21 26 L3 26 Z M6 17 L22 17 L22 22 L6 22 Z M41 22 L47 22 L46 25 L40.5 25 Z M111 13 L113 13 L113 16.5 L111 16.5 Z M114.2 13 L115.8 13 L115.8 16.5 L114.2 16.5 Z" />
            {/* Heavy straight 5-round anti-materiel box mag */}
            <polygon points="56,21.5 66,21.5 66.5,31.5 56.5,31.5" />
            {/* Huge tall tactical sniper scope with turret & sunshade */}
            <path d="M36 5 L41 4 L64 4 L71 3.2 L71 9.8 L64 9 L41 9 L36 8 Z" />
            <rect x="51" y="2.2" width="4" height="2" />
            <rect x="43" y="8.8" width="3" height="3" />
            <rect x="59" y="8.8" width="3" height="3" />
            {/* Folded under-barrel bipod leg */}
            <polygon points="82,20 86,20 96,26.5 92.5,27.5" />
          </g>
        );

      case 'ares':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Heavy box-fed LMG with elongated vented cooling shroud & chunky ammo box */}
            <path d="M6 14 L29 13 L33 10 L78 10 L81 11.5 L106 11.5 L106 13.5 L113 13.5 L113 17 L106 17 L106 19.5 L78 19.5 L75 21.5 L52 21.5 L49 26.5 L41 26.5 L38 35 L30 35 L33 22 L28 21.5 L6 26 Z M42 22 L48 22 L47 25 L41.5 25 Z M83 13.5 L88 13.5 L88 16 L83 16 Z M90.5 13.5 L95.5 13.5 L95.5 16 L90.5 16 Z M98 13.5 L103 13.5 L103 16 L98 16 Z" />
            {/* Chunky rectangular 50-rd box magazine */}
            <rect x="56" y="21.5" width="16" height="12.5" rx="1.2" />
            {/* Top tactical rail sight */}
            <polygon points="44,10 46,6.8 60,6.8 62,10" />
          </g>
        );

      case 'odin':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Colossal rotary-shroud heavy machine gun with top carry handle & giant ammo drum */}
            <path d="M5 13 L26 12.5 L30 9.5 L40 9.5 L42 5.5 L69 5.5 L71 9.5 L84 9.5 L87 11.5 L114 11.5 L114 21.5 L87 21.5 L83 23.5 L78 23.5 L82 30 L77 31 L73 23.5 L51 23.5 L48 27.5 L40 27.5 L37 35.5 L29 35.5 L32 23 L25 22.5 L5 26.5 Z M44 7.5 L67 7.5 L68 9.8 L43 9.8 Z M41 23.5 L47 23.5 L46 26 L40.5 26 Z M89 13.5 L95 13.5 L95 15.5 L89 15.5 Z M97.5 13.5 L103.5 13.5 L103.5 15.5 L97.5 15.5 Z M106 13.5 L111 13.5 L111 15.5 L106 15.5 Z M89 17.5 L95 17.5 L95 19.5 L89 19.5 Z M97.5 17.5 L103.5 17.5 L103.5 19.5 L97.5 19.5 Z M106 17.5 L111 17.5 L111 19.5 L106 19.5 Z" />
            {/* Giant 100-rd underslung drum/box magazine */}
            <path d="M54 23.5 L73 23.5 L73 33.5 C73 36.8 68.8 39 63.5 39 C58.2 39 54 36.8 54 33.5 Z" />
          </g>
        );

      case 'headhunter':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Chamber's signature gilded heavy pistol: sleek long angular vented barrel, geometric frame & reflex rail */}
            <path d="M22 36 L26 22 L21 17 L26 11 L43 11 L46 9.5 L99 9.5 L104 12.5 L102 18 L94 20 L62 20 L58 26.5 L46 26.5 L43 22.5 L37 25 L34 36 Z M46 21 L55 21 L53.5 24.5 L45.5 24.5 Z M52 12 L64 12 L62.5 15 L50.5 15 Z M70 12 L78 12 L76.8 14.2 L68.8 14.2 Z M82 12 L90 12 L88.8 14.2 L80.8 14.2 Z" />
            {/* Sleek precision top micro-optic sight */}
            <polygon points="44,9.5 47,6 59,6 61,9.5" />
            {/* Geometric gold filigree under-barrel rail weight */}
            <polygon points="65,20.5 92,20.5 89,23.5 67,23.5" />
          </g>
        );

      case 'tour_de_force':
        return (
          <g fill={color} fillRule="evenodd">
            {/* Chamber's signature aristocratic golden sniper: skeletonized frame, elongated fluted barrel & sculpted scope */}
            <path d="M4 15 L25 14 L32 11 L73 11 L78 13 L110 13 L113 10.8 L118 11.5 L118 17.5 L113 18.2 L110 16.2 L85 16.2 L82 19.5 L65 19.5 L62 21.5 L49 21.5 L46 26.5 L38 26.5 L35 35.5 L28 35.5 L31 22.5 L23 22.5 L19 26.5 L4 26.5 Z M8 17.5 L22 17.5 L20.5 22 L8 22 Z M40 22 L45.5 22 L44.5 24.8 L39.5 24.8 Z M88 13.8 L95 13.8 L95 15.3 L88 15.3 Z M98 13.8 L105 13.8 L105 15.3 L98 15.3 Z" />
            {/* Aristocratic slim golden 5-rd magazine */}
            <polygon points="54,21.5 63.5,21.5 62,31 53,31" />
            {/* Sleek elevated Art-Deco gilded sniper optic */}
            <path d="M36 5.5 L43 4.2 L65 4.2 L72 3.2 L71 9.5 L65 8.8 L43 8.8 L36 7.8 Z M46 5.6 L61 5.6 L61 7.4 L46 7.4 Z" />
            <polygon points="43,8.8 46.5,8.8 45.5,11.4 42,11.4" />
            <polygon points="59,8.8 62.5,8.8 61.5,11.4 58,11.4" />
          </g>
        );
    }
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 120 42"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {renderWeapon()}
    </svg>
  );
}

export interface AgentPortraitSvgProps {
  agent: ValAgentId;
  size?: number;
  className?: string;
}

export function AgentPortraitSvg({ agent, size = 48, className }: AgentPortraitSvgProps) {
  const { palette, role } = VAL_AGENTS[agent];
  const ink = palette.accent;
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <path fill="#0b1421" d="M0 0H64V64H0Z" />
      <path fill={ink} opacity=".35" d="M0 0H64L0 62Z" />
      <path fill={ink} d="M0 64V58L21 48H43L64 58V64Z" />
      <path fill="#253749" d="M9 64L6 52L23 48H41L58 52L55 64Z" />
      {role === 'Sentinel' && <circle cx="32" cy="25" r="23" fill="none" stroke={ink} strokeWidth="4" />}
      {role === 'Duelist' && <path fill={ink} d="M12 29L5 3L28 19H36L59 3L52 29Z" />}
      {role === 'Initiator' && <path fill={ink} d="M10 40L6 7L15 13L21 38ZM54 40L58 7L49 13L43 38Z" />}
      <path
        fill="#101c29"
        stroke={ink}
        strokeWidth="1.5"
        d="M12 23L21 10L32 7L43 10L52 23L49 42L38 55H26L15 42Z"
      />
      <path fill={ink} opacity=".54" d="M13 24L21 11L32 8L43 11L51 24L32 19ZM15 36L28 41L32 54H26L16 42Z" />
      {role === 'Controller' && (
        <path fill="#243348" stroke={ink} strokeWidth="2.5" d="M2 22L23 9H41L62 22Z" />
      )}
      <path fill={ink} d="M32 16L36 22L32 27L28 22ZM16 26L30 30V34L19 32ZM48 26L34 30V34L45 32Z" />
      <path fill="#fff" d="M19 28L29 31L22 31ZM45 28L35 31L42 31Z" />
      <path stroke="#93aabd" strokeWidth="2" d="M28 42L29 48M32 41V49M36 42L35 48" />
    </svg>
  );
}

export interface AbilityIconSvgProps {
  agent: ValAgentId;
  slot: ValAbilitySlot;
  size?: number;
  color?: string;
}

/**
 * 32 crisp minimalist Riot-style geometric ability icons (8 Agents × C / Q / E / X).
 */
export function AbilityIconSvg({ agent, slot, size = 24, color = 'currentColor' }: AbilityIconSvgProps) {
  const renderGlyph = () => {
    switch (agent) {
      case 'jett':
        switch (slot) {
          case 'C':
            // Cloudburst — swirling cloud vortex sphere
            return (
              <g fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 20 C5 14 9 8 16 8 C22 8 26 12 26 17 C26 22 22 25 16 25 C12 25 10 22 10 19 C10 16 13 14 16 14 C19 14 21 16 20 18.5 C19 20.5 16.5 21 15 19.5" />
                <path d="M4 24 C8 25 11 26 15 26" strokeWidth="1.8" />
              </g>
            );
          case 'Q':
            // Updraft — twin sharp upward wind chevrons + lift streaks
            return (
              <g fill={color}>
                <polygon points="16,4 27,15 23,15 16,8.5 9,15 5,15" />
                <polygon points="16,13 26,23 22,23 16,17 10,23 6,23" />
                <rect x="14.7" y="21" width="2.6" height="7" rx="1" />
              </g>
            );
          case 'E':
            // Tailwind — speed-streaked wind dash arrow
            return (
              <g fill={color}>
                <polygon points="16,6 28,16 16,26 16,20.5 21.5,16 16,11.5" />
                <polygon points="4,10 15,10 12.5,12.8 4,12.8" />
                <polygon points="7,14.6 18.5,14.6 16,17.4 7,17.4" />
                <polygon points="4,19.2 15,19.2 12.5,22 4,22" />
              </g>
            );
          case 'X':
            // Blade Storm — iconic fan of 5 sharp kunai daggers
            return (
              <g fill={color}>
                <polygon points="16,3 18.2,13 16,21 13.8,13" />
                <polygon points="8.5,5.5 13.2,14 12.6,21.5 8.8,15.5" />
                <polygon points="23.5,5.5 23.2,15.5 19.4,21.5 18.8,14" />
                <polygon points="3.5,12 10.5,17.5 11.2,24 6,20" />
                <polygon points="28.5,12 26,20 20.8,24 21.5,17.5" />
                <circle cx="16" cy="26.5" r="2.1" />
              </g>
            );
        }
        break;

      case 'phoenix':
        switch (slot) {
          case 'C':
            // Blaze — rising stylized flame wall tongues
            return (
              <g fill={color}>
                <path d="M5 26 L5 18 C5 14 8 11 8 8 C10 11 11 14 11 17 C12 13 14 8 16 4 C18 8 20 13 21 17 C21 14 22 11 24 8 C24 11 27 14 27 18 L27 26 Z" />
                <rect x="4" y="27.2" width="24" height="2.2" rx="1" />
              </g>
            );
          case 'Q':
            // Curveball — curving arc trail + starburst blinding flare orb
            return (
              <g fill={color}>
                <path
                  d="M5 25 C5 15 11 11 17 11"
                  fill="none"
                  stroke={color}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <polygon points="21,4 22.8,10.2 29,12 22.8,13.8 21,20 19.2,13.8 13,12 19.2,10.2" />
              </g>
            );
          case 'E':
            // Hot Hands — crackling molten fireball
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M16 4 C20 8 25 12 25 18.5 C25 24 21 28 16 28 C11 28 7 24 7 18.5 C7 14 10 10.5 11.5 9 C11.5 11.5 13 12.5 13.5 11.5 C14.5 9 14.5 6.5 16 4 Z M16 14 C13.8 16.5 12.5 18.5 12.5 20.5 A3.5 3.5 0 0 0 19.5 20.5 C19.5 18.5 18.2 16.5 16 14 Z" />
              </g>
            );
          case 'X':
            // Run It Back — rising phoenix wings over fire mark
            return (
              <g fill={color}>
                <path d="M16 6 L19 14 L16 18 L13 14 Z" />
                <path d="M13 17 L4 8 L6 16 L3 17 L11 22 L14 21 Z" />
                <path d="M19 17 L28 8 L26 16 L29 17 L21 22 L18 21 Z" />
                <polygon points="16,20 20,25 16,29 12,25" />
              </g>
            );
        }
        break;

      case 'omen':
        switch (slot) {
          case 'C':
            // Shrouded Step — shadowy teleport rings + emerging step chevron
            return (
              <g fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <ellipse cx="16" cy="23.5" rx="10.5" ry="3.8" />
                <ellipse cx="16" cy="23.5" rx="5.5" ry="1.8" strokeWidth="1.6" />
                <path d="M16 21 L16 7" />
                <polyline points="11,11.5 16,6.5 21,11.5" />
              </g>
            );
          case 'Q':
            // Paranoia — ghostly nearsight eye emitting shadow wave
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M3 16 C7 9.5 12 7.5 16 7.5 C20 7.5 25 9.5 29 16 C25 22.5 20 24.5 16 24.5 C12 24.5 7 22.5 3 16 Z M16 11 A5 5 0 1 0 16 21 A5 5 0 1 0 16 11 Z" />
                <polygon points="16,12.5 17.8,16 16,19.5 14.2,16" />
              </g>
            );
          case 'E':
            // Dark Cover — hollow eclipse smoke sphere with orbiting arc
            return (
              <g fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round">
                <circle cx="16" cy="16" r="7.5" />
                <circle cx="16" cy="16" r="3" fill={color} stroke="none" />
                <path d="M5 12 C8 5 18 3.5 24.5 8" />
                <path d="M27 20 C24 27 14 28.5 7.5 24" />
              </g>
            );
          case 'X':
            // From The Shadows — shrouded hooded phantom emerging from void
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M16 4 C22 7 25 13 24 22 L28 27 L21 26 L19 29 L16 26 L13 29 L11 26 L4 27 L8 22 C7 13 10 7 16 4 Z M12.5 13.5 L14 13.5 L14 19 L12.5 19 Z M15.3 12 L16.7 12 L16.7 20.5 L15.3 20.5 Z M18 13.5 L19.5 13.5 L19.5 19 L18 19 Z" />
              </g>
            );
        }
        break;

      case 'sova':
        switch (slot) {
          case 'C':
            // Owl Drone / Recon Pulse — angular winged owl drone with central scanning lens
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M2 12 L10 10 L16 6 L22 10 L30 12 L25 18 L20 17 L16 26 L12 17 L7 18 Z M16 12 A3.2 3.2 0 1 0 16 18.4 A3.2 3.2 0 1 0 16 12 Z" />
                <circle cx="16" cy="15.2" r="1.4" />
              </g>
            );
          case 'Q':
            // Shock Bolt — jagged lightning-bolt arrow
            return (
              <g fill={color}>
                <polygon points="18,3 9,17 15.5,17 13.5,29 23,14.5 16.8,14.5" />
                <polygon points="5,24 10,20 11,22 6,27" opacity="0.85" />
              </g>
            );
          case 'E':
            // Recon Bolt — sonar arrow radiating radar waves
            return (
              <g fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <line x1="6" y1="26" x2="21" y2="11" />
                <polygon points="24,8 16.5,9.5 22.5,15.5" fill={color} stroke="none" />
                <path d="M18 4.5 A9.5 9.5 0 0 1 27.5 14" />
                <path d="M21.5 3 A13 13 0 0 1 29 10.5" strokeWidth="1.6" />
              </g>
            );
          case 'X':
            // Hunter's Fury — triple piercing energy beams across reticle diamond
            return (
              <g fill={color}>
                <polygon points="3,11 26,5 29,8 4,14" />
                <polygon points="3,17 29,11 29,14.5 3,20.5" />
                <polygon points="4,23 28,17.5 26,21 6,26.5" />
              </g>
            );
        }
        break;

      case 'sage':
        switch (slot) {
          case 'C':
            // Barrier Orb — 4-pillar crystalline ice wall
            return (
              <g fill={color}>
                <polygon points="3,12 6,8 9,12 9,27 3,27" />
                <polygon points="10.2,10 13.2,5.5 16.2,10 16.2,27 10.2,27" />
                <polygon points="17.4,10 20.4,5.5 23.4,10 23.4,27 17.4,27" />
                <polygon points="24.6,12 27.2,8.5 29.8,12 29.8,27 24.6,27" />
              </g>
            );
          case 'Q':
            // Slow Orb — cracked frost crystal orb
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M16 4 L25 9.5 L26 21 L16 28 L6 21 L7 9.5 Z M15 8 L13 14.5 L8.5 15 L14.5 17.5 L15.5 24 L18 17.5 L23.5 16 L18 13.5 Z" />
              </g>
            );
          case 'E':
            // Healing Orb — radiant jade cross nested in orb halo
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M16 4 A12 12 0 1 0 16 28 A12 12 0 1 0 16 4 Z M16 7.2 A8.8 8.8 0 1 1 16 24.8 A8.8 8.8 0 1 1 16 7.2 Z" />
                <polygon points="14,10 18,10 18,14 22,14 22,18 18,18 18,22 14,22 14,18 10,18 10,14 14,14" />
              </g>
            );
          case 'X':
            // Resurrection — glowing rising spirit silhouette with halo wings
            return (
              <g fill={color}>
                <circle cx="16" cy="8.5" r="3.2" />
                <path d="M11 14 C13 12.5 19 12.5 21 14 L23 23 L19 22 L18 28 L14 28 L13 22 L9 23 Z" />
                <path d="M4 13 C6 17 8 19 10 20 L8 15 Z" />
                <path d="M28 13 C26 17 24 19 22 20 L24 15 Z" />
              </g>
            );
        }
        break;

      case 'reyna':
        switch (slot) {
          case 'C':
            // Leer — glaring horned demonic eye with vertical slit pupil
            return (
              <g fill={color} fillRule="evenodd">
                {/* Twin swept upper horns */}
                <path d="M5 10 L11 12.5 L8 16 L3 14 Z M27 10 L21 12.5 L24 16 L29 14 Z" />
                {/* Glaring almond eye frame with glowing ring cutout */}
                <path d="M4 18 C8.5 11.5 13 9.5 16 9.5 C19 9.5 23.5 11.5 28 18 C23.5 24 19 26 16 26 C13 26 8.5 24 4 18 Z M16 12.8 A5 5 0 1 0 16 22.8 A5 5 0 1 0 16 12.8 Z" />
                {/* Razor vertical demonic slit pupil */}
                <polygon points="16,13.4 17.7,17.8 16,22.2 14.3,17.8" />
                {/* Upper flare spike */}
                <polygon points="16,4 17.8,8.5 14.2,8.5" />
              </g>
            );
          case 'Q':
            // Devour — swirling Soul Orb devour vortex
            return (
              <g fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round">
                <circle cx="16" cy="16" r="4.2" fill={color} stroke="none" />
                <path d="M16 4 C23 4 28 9.5 27 16.5" />
                <path d="M27.5 19 C25.5 25.5 19 29 12.5 27" />
                <path d="M10 26.5 C4.5 23.5 3 16 6.5 10" />
                <polygon points="16,2.5 19.5,5.5 14.5,6.5" fill={color} stroke="none" />
                <polygon points="28,21 24.5,22 25.8,17.5" fill={color} stroke="none" />
                <polygon points="5.2,9 9.2,8.8 7.5,12.8" fill={color} stroke="none" />
              </g>
            );
          case 'E':
            // Dismiss — phasing diamond spirit silhouette dissolving into echo streaks
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M18 4 L27 16 L18 28 L11 16 Z M18 10.5 L22 16 L18 21.5 L14.5 16 Z" />
                {/* Horizontal phase-shift trail bars */}
                <polygon points="3,9.5 12,9.5 10.5,12 3,12" />
                <polygon points="5.5,14.8 11,14.8 10,17.2 5.5,17.2" />
                <polygon points="3,20 12,20 10.5,22.5 3,22.5" />
              </g>
            );
          case 'X':
            // Empress — crowned demonic Empress emblem
            return (
              <g fill={color} fillRule="evenodd">
                {/* Three-spiked Empress crown */}
                <polygon points="6,13 8.5,5.5 13.5,10 16,3.5 18.5,10 23.5,5.5 26,13" />
                {/* Fierce demonic crest face with glaring eye cutouts & fangs */}
                <path d="M7.5 15 L24.5 15 L23 23.5 L16 29 L9 23.5 Z M10.5 18 L14.8 19.6 L13.8 21.5 L10.8 20.5 Z M21.5 18 L17.2 19.6 L18.2 21.5 L21.2 20.5 Z" />
              </g>
            );
        }
        break;

      case 'brimstone':
        switch (slot) {
          case 'C':
            // Stim Beacon — pulsing radio Stim Beacon
            return (
              <g fill={color}>
                {/* Pulsing radio waves */}
                <path
                  d="M9.5 12.5 A8.5 8.5 0 0 1 22.5 12.5"
                  fill="none"
                  stroke={color}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <path
                  d="M5.5 9 A13.5 13.5 0 0 1 26.5 9"
                  fill="none"
                  stroke={color}
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
                {/* Beacon emitter spire & grounded tactical base */}
                <circle cx="16" cy="14" r="2.6" />
                <rect x="14.6" y="16" width="2.8" height="6" />
                <polygon points="8,22 24,22 27,27.5 5,27.5" />
              </g>
            );
          case 'Q':
            // Incendiary — angled fiery grenade/flame shell
            return (
              <g fill={color} fillRule="evenodd">
                {/* Angled grenade canister body */}
                <path d="M5 22 L14 13 L20 19 L11 28 C9 29 4 24 5 22 Z M10.5 19 L13.5 16 L16.5 19 L13.5 22 Z" />
                {/* Erupting incendiary flame plume */}
                <path d="M17 11 C17.5 7 21 5 22 3 C23 6 26 7 26.5 11 C27 14 24.5 16.5 22 17 C20 16.5 17 14 17 11 Z" />
                <polygon points="24,18 28.5,16.5 26,20.5" />
              </g>
            );
          case 'E':
            // Sky Smoke — triple descending orbital Sky Smoke domes
            return (
              <g fill={color}>
                {/* Descending orbital drop indicators */}
                <rect x="15" y="3" width="2" height="5.5" rx="0.8" />
                <rect x="8.5" y="5" width="2" height="4.5" rx="0.8" />
                <rect x="21.5" y="5" width="2" height="4.5" rx="0.8" />
                {/* Three overlapping solid tactical smoke domes */}
                <circle cx="16" cy="15.5" r="5.5" />
                <circle cx="9.5" cy="21" r="5" />
                <circle cx="22.5" cy="21" r="5" />
                <rect x="7" y="21" width="18" height="5" />
              </g>
            );
          case 'X':
            // Orbital Strike — massive descending orbital sky laser beam
            return (
              <g fill={color}>
                {/* Colossal descending orbital beam */}
                <polygon points="11.5,2 20.5,2 22,22 10,22" />
                {/* Flanking energy shock lines */}
                <rect x="7" y="5" width="2" height="13" rx="0.8" opacity="0.82" />
                <rect x="23" y="5" width="2" height="13" rx="0.8" opacity="0.82" />
                {/* Ground blast shockwave ring */}
                <ellipse cx="16" cy="24.5" rx="12.5" ry="4" fill="none" stroke={color} strokeWidth="2.2" />
                <ellipse cx="16" cy="24.5" rx="6.5" ry="2" />
              </g>
            );
        }
        break;

      case 'chamber':
        switch (slot) {
          case 'C':
            // Trademark — scanning mechanical spider-eye sensor
            return (
              <g fill={color} fillRule="evenodd">
                {/* Overhead detection radar arc */}
                <path
                  d="M9 8.5 A10 10 0 0 1 23 8.5"
                  fill="none"
                  stroke={color}
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
                {/* Central mechanical optic sphere */}
                <path d="M16 11 A5.8 5.8 0 1 0 16 22.6 A5.8 5.8 0 1 0 16 11 Z M16 14.3 A2.5 2.5 0 1 1 16 19.3 A2.5 2.5 0 1 1 16 14.3 Z" />
                <circle cx="16" cy="16.8" r="1.2" />
                {/* Four angled mechanical spider legs */}
                <path
                  d="M11 19 L5 23 L4 27 M21 19 L27 23 L28 27 M13 22 L10 27.5 M19 22 L22 27.5"
                  fill="none"
                  stroke={color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          case 'Q':
            // Headhunter — heavy gold-etched revolver/pistol glyph
            return (
              <g fill={color} fillRule="evenodd">
                <path d="M4 11 L28 11 L28 15.5 L24 17 L15 17 L13.5 21 L10.5 21 L9 27 L4.5 27 L6.5 17.5 L4 15.5 Z M10.5 17 L13.5 17 L12.8 19.5 L10 19.5 Z" />
                {/* Crisp reflex sight notch & precision top bar */}
                <rect x="8.5" y="8" width="6" height="2" rx="0.5" />
                <polygon points="18,18.5 25,18.5 23.5,21 17,21" />
              </g>
            );
          case 'E':
            // Rendezvous — crisp geometric teleport anchor crest
            return (
              <g fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                {/* Outer Art-Deco anchor diamond */}
                <polygon points="16,3.5 25.5,14 16,24.5 6.5,14" />
                {/* Inner radiant anchor core */}
                <polygon points="16,9.5 20,14 16,18.5 12,14" fill={color} stroke="none" />
                {/* Grounded anchor teleport ring */}
                <path d="M6 25.5 Q16 30 26 25.5" />
                <line x1="16" y1="24.5" x2="16" y2="28" />
              </g>
            );
          case 'X':
            // Tour De Force — sleek gold crosshair sniper emblem
            return (
              <g fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
                {/* Precision sniper scope ring */}
                <circle cx="16" cy="16" r="9.5" />
                {/* Cardinal precision reticle ticks */}
                <line x1="16" y1="2.5" x2="16" y2="8.5" />
                <line x1="16" y1="23.5" x2="16" y2="29.5" />
                <line x1="2.5" y1="16" x2="8.5" y2="16" />
                <line x1="23.5" y1="16" x2="29.5" y2="16" />
                {/* Central gilded diamond kill-mark */}
                <polygon points="16,11.5 20.5,16 16,20.5 11.5,16" fill={color} stroke="none" />
              </g>
            );
        }
        break;
    }
    return null;
  };

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {renderGlyph()}
    </svg>
  );
}

export interface ShieldCrestSvgProps {
  kind: ValShieldId;
  size?: number;
}

/**
 * Beveled VALORANT Armor Shield Crest:
 * - none: muted slate tactical outline
 * - light: half-filled glowing teal-cyan crest
 * - heavy: full radiant armored crest with luminous core diamond
 */
export function ShieldCrestSvg({ kind, size = 28 }: ShieldCrestSvgProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `val-shield-${kind}-${uid}`;

  if (kind === 'none') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <polygon
          points="16,3 27,7 26,18 16,29 6,18 5,7"
          fill="rgba(148,163,184,0.08)"
          stroke="#64748b"
          strokeWidth="1.8"
          strokeLinejoin="miter"
        />
        <polygon
          points="16,7 23,9.5 22.3,16.8 16,24.2 9.7,16.8 9,9.5"
          fill="none"
          stroke="#475569"
          strokeWidth="1.1"
          strokeDasharray="2.5 2"
        />
      </svg>
    );
  }

  if (kind === 'light') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#5eead4" />
            <stop offset="100%" stopColor="#0d9488" />
          </linearGradient>
        </defs>
        {/* Outer shield dark backing */}
        <polygon points="16,3 27,7 26,18 16,29 6,18 5,7" fill="#0f1e26" stroke="#2dd4bf" strokeWidth="1.8" />
        {/* Half-filled left radiant teal plate */}
        <polygon points="16,4.5 16,27.2 7.2,17.5 6.4,8" fill={`url(#${gradId})`} />
        {/* Inner bevel chevron */}
        <polygon
          points="16,7.5 23,10 22.3,16.8 16,24 9.7,16.8 9,10"
          fill="none"
          stroke="#99f6e4"
          strokeWidth="1"
          opacity="0.85"
        />
        <line x1="16" y1="4.5" x2="16" y2="27.2" stroke="#ccfbf1" strokeWidth="1.1" opacity="0.9" />
      </svg>
    );
  }

  // Heavy Shield
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#99f6e4" />
          <stop offset="45%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      {/* Armored shoulder wing accents */}
      <polygon points="2,8 6,6 6.5,14 3.2,13" fill="#2dd4bf" opacity="0.85" />
      <polygon points="30,8 26,6 25.5,14 28.8,13" fill="#2dd4bf" opacity="0.85" />
      {/* Full radiant armored crest */}
      <polygon
        points="16,2.5 27.5,6.8 26.2,18.4 16,29.5 5.8,18.4 4.5,6.8"
        fill={`url(#${gradId})`}
        stroke="#ccfbf1"
        strokeWidth="1.6"
      />
      {/* Right-half darker facet for 3D metallic bevel */}
      <polygon points="16,3.5 26.5,7.4 25.4,18 16,28.4" fill="#042f2e" opacity="0.28" />
      {/* Bright inner core diamond */}
      <polygon points="16,8.5 21.5,14.5 16,22.5 10.5,14.5" fill="#ecfeff" opacity="0.92" />
      <polygon points="16,11 19,14.8 16,19.5 13,14.8" fill="#14b8a6" />
    </svg>
  );
}

export interface SpikeIconSvgProps {
  size?: number;
  color?: string;
}

/**
 * Iconic VALORANT Radianite Spike cylinder device silhouette.
 */
export function SpikeIconSvg({ size = 20, color = '#ff4655' }: SpikeIconSvgProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <g fill={color}>
        {/* Top radianite cap & finial */}
        <polygon points="14,2 17,6 11,6" />
        <rect x="11.5" y="6.8" width="5" height="3.2" rx="0.6" />
        {/* Side outer stabilizer blades */}
        <polygon points="9.5,8.5 5.5,13 5.5,20.5 8.5,22 9.5,11" />
        <polygon points="18.5,8.5 22.5,13 22.5,20.5 19.5,22 18.5,11" />
        {/* Central core chamber */}
        <polygon points="11.2,11 16.8,11 17.5,18.5 14,21.5 10.5,18.5" />
        {/* Grounded 3-prong anchor feet */}
        <polygon points="8.5,22.5 4.5,26 8,26 11,23.2" />
        <polygon points="19.5,22.5 23.5,26 20,26 17,23.2" />
        <rect x="12.6" y="22.4" width="2.8" height="3.6" rx="0.5" />
      </g>
      {/* Glowing central core eyelet */}
      <circle cx="14" cy="15.2" r="1.8" fill="#0b1018" />
      <circle cx="14" cy="15.2" r="0.9" fill="#ffffff" opacity="0.9" />
    </svg>
  );
}

export interface KillBannerMedallionSvgProps {
  streak: number;
  headshot: boolean;
  size?: number;
}

/**
 * Authentic VALORANT Metallic Winged Skull / Starburst Kill Medallion.
 * Scales smoothly in visual prestige from 1K → 2K → 3K → 4K → 5K ACE,
 * with a distinct golden headshot crosshair glint when `headshot === true`.
 */
export function KillBannerMedallionSvg({ streak, headshot, size = 92 }: KillBannerMedallionSvgProps) {
  const uid = useId().replace(/:/g, '');
  const clamped = Math.max(1, Math.min(5, Math.floor(streak || 1)));
  const isAce = clamped >= 5;
  const wingGrad = `val-kb-wing-${uid}`;
  const crestGrad = `val-kb-crest-${uid}`;
  const coreGrad = `val-kb-core-${uid}`;

  const primaryColor = isAce ? '#fbbf24' : clamped >= 4 ? '#f43f5e' : '#ff4655';
  const secondaryColor = isAce ? '#fef08a' : clamped >= 3 ? '#fbbf24' : '#e2e8f0';

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={wingGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isAce ? '#fef08a' : clamped >= 3 ? '#fde68a' : '#f8fafc'} />
          <stop offset="50%" stopColor={isAce ? '#f59e0b' : clamped >= 3 ? '#cbd5e1' : '#94a3b8'} />
          <stop offset="100%" stopColor={isAce ? '#b45309' : '#475569'} />
        </linearGradient>
        <linearGradient id={crestGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={isAce ? '#ff4655' : '#2a1622'} />
          <stop offset="55%" stopColor={isAce ? '#9f1239' : '#181824'} />
          <stop offset="100%" stopColor="#0b0d14" />
        </linearGradient>
        <radialGradient id={coreGrad} cx="50%" cy="46%" r="50%">
          <stop offset="0%" stopColor={primaryColor} stopOpacity="0.58" />
          <stop offset="65%" stopColor={primaryColor} stopOpacity="0.14" />
          <stop offset="100%" stopColor={primaryColor} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Radiant energy aura behind medallion (intensifies with streak) */}
      <circle cx="60" cy="56" r={30 + clamped * 5} fill={`url(#${coreGrad})`} />

      {/* 5K ACE: Glorious golden-crimson sunburst rays */}
      {isAce && (
        <g fill="#fbbf24" opacity="0.88">
          <polygon points="60,4 64,26 56,26" />
          <polygon points="24,18 42,35 36,40" />
          <polygon points="96,18 84,40 78,35" />
          <polygon points="10,56 32,52 32,60" />
          <polygon points="110,56 88,60 88,52" />
          <polygon points="24,94 42,76 37,71" />
          <polygon points="96,94 83,71 78,76" />
        </g>
      )}

      {/* 3K+ Inner crimson-gold starburst backplate */}
      {clamped >= 3 && (
        <polygon
          points="60,15 74,34 96,38 80,56 87,78 60,72 33,78 40,56 24,38 46,34"
          fill={isAce ? '#dc2626' : '#881337'}
          stroke={secondaryColor}
          strokeWidth="1.2"
          opacity="0.9"
        />
      )}

      {/* 2K+ Flanking Metallic Wings (Single at 2K-3K, Double-Tier Majestic Wings at 4K-5K) */}
      {clamped >= 2 && (
        <g>
          {/* Upper primary swept wing blades */}
          <polygon
            points="36,48 8,34 15,48 25,52 36,56"
            fill={`url(#${wingGrad})`}
            stroke="#0f172a"
            strokeWidth="1"
          />
          <polygon
            points="84,48 112,34 105,48 95,52 84,56"
            fill={`url(#${wingGrad})`}
            stroke="#0f172a"
            strokeWidth="1"
          />
          {/* Mid wing feathers */}
          <polygon points="36,57 14,54 22,64 38,63" fill={`url(#${wingGrad})`} opacity="0.92" />
          <polygon points="84,57 106,54 98,64 82,63" fill={`url(#${wingGrad})`} opacity="0.92" />
        </g>
      )}

      {/* 4K+ Lower secondary double-wings & crimson/gold wing trim */}
      {clamped >= 4 && (
        <g>
          <polygon
            points="38,65 18,69 27,77 42,71"
            fill={primaryColor}
            stroke={secondaryColor}
            strokeWidth="0.9"
          />
          <polygon
            points="82,65 102,69 93,77 78,71"
            fill={primaryColor}
            stroke={secondaryColor}
            strokeWidth="0.9"
          />
          <polygon points="35,44 14,24 22,38 37,47" fill={secondaryColor} opacity="0.95" />
          <polygon points="85,44 106,24 98,38 83,47" fill={secondaryColor} opacity="0.95" />
        </g>
      )}

      {/* 4K+ Crown / Crest Spikes atop medallion */}
      {clamped >= 4 && (
        <g fill={isAce ? '#fbbf24' : '#f8fafc'} stroke="#0f172a" strokeWidth="0.9">
          <polygon points="60,11 65,26 55,26" />
          <polygon points="46,17 54,28 47,30" />
          <polygon points="74,17 73,30 66,28" />
        </g>
      )}

      {/* Central Beveled VALORANT Hex-Diamond Crest Frame */}
      <polygon
        points="60,22 86,38 82,70 60,88 38,70 34,38"
        fill={`url(#${crestGrad})`}
        stroke={isAce ? '#fde047' : primaryColor}
        strokeWidth="2.8"
      />
      <polygon
        points="60,27 81,40.5 77.5,67.5 60,82.5 42.5,67.5 39,40.5"
        fill="none"
        stroke={secondaryColor}
        strokeWidth="1.2"
        opacity="0.72"
      />

      {/* Stylized Sharp Metallic Tactical Skull Emblem */}
      <g>
        {/* Cranium & cheekbones */}
        <path
          d="M46 49 C46 39 52 34 60 34 C68 34 74 39 74 49 L71 58 L67 60 L66 68 L54 68 L53 60 L49 58 Z"
          fill={isAce ? '#fef9c3' : '#f1f5f9'}
          stroke="#0f172a"
          strokeWidth="1.3"
        />
        {/* Sharp dark brow / eye sockets */}
        <polygon points="49.5,48.5 57.5,51.2 56.2,55.8 50.5,54.5" fill="#0b0d14" />
        <polygon points="70.5,48.5 62.5,51.2 63.8,55.8 69.5,54.5" fill="#0b0d14" />
        {/* Glowing crimson/gold eye embers at 3K+ */}
        {clamped >= 3 && (
          <>
            <circle cx="53.5" cy="52.4" r="1.4" fill={primaryColor} />
            <circle cx="66.5" cy="52.4" r="1.4" fill={primaryColor} />
          </>
        )}
        {/* Nasal cavity & sharp jaw teeth slits */}
        <polygon points="60,55.5 62.2,60.5 57.8,60.5" fill="#0b0d14" />
        <rect x="56" y="63.5" width="1.8" height="4.5" fill="#0b0d14" />
        <rect x="59.1" y="63.5" width="1.8" height="4.5" fill="#0b0d14" />
        <rect x="62.2" y="63.5" width="1.8" height="4.5" fill="#0b0d14" />
      </g>

      {/* Headshot Golden Crosshair & Specular Diamond Glint */}
      {headshot && (
        <g>
          <circle cx="60" cy="44" r="9.5" fill="none" stroke="#fde047" strokeWidth="1.6" opacity="0.95" />
          <line x1="60" y1="30" x2="60" y2="39" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="60" y1="49" x2="60" y2="57" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="46" y1="44" x2="55" y2="44" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="65" y1="44" x2="74" y2="44" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
          {/* 4-point diamond headshot flare */}
          <polygon
            points="60,38.5 61.6,42.4 65.5,44 61.6,45.6 60,49.5 58.4,45.6 54.5,44 58.4,42.4"
            fill="#ffffff"
          />
        </g>
      )}

      {/* 1K -> 5K Illuminated Diamond Streak Pips along bottom arc */}
      <g>
        {[1, 2, 3, 4, 5].map((idx) => {
          const lit = idx <= clamped;
          const x = 36 + (idx - 1) * 12;
          const y = idx === 3 ? 104 : idx === 2 || idx === 4 ? 101.5 : 97.5;
          return (
            <polygon
              key={idx}
              points={`${x},${y - 4.2} ${x + 3.6},${y} ${x},${y + 4.2} ${x - 3.6},${y}`}
              fill={lit ? (isAce ? '#fde047' : '#ff4655') : 'rgba(148,163,184,0.22)'}
              stroke={lit ? '#ffffff' : 'rgba(148,163,184,0.45)'}
              strokeWidth={lit ? '1.1' : '0.8'}
            />
          );
        })}
      </g>
    </svg>
  );
}
