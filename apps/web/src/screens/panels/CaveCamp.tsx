import {
  CAVE_DISHES,
  CAVE_GEMS,
  CAVE_REGIONS,
  CAVE_SKIES,
  CAVE_TROPHIES,
  canCook,
  caveDish,
  caveOmen,
  emptyLore,
  CROPS,
  type CropId,
  gemText,
  GEM_ELEMENT_IDS,
  GEM_ELEMENTS,
  guardianName,
  LORE_FOE_NAMES,
  LORE_FOES,
  LORE_SIZE,
  LORE_TITLE,
  loreCount,
  REACTIONS,
  type CaveSnapshot,
  type CaveTripView,
  type DishId,
} from '@cozy/game-data';
import { Check, CloudSun, Fish, Lock, MoonStar, Soup } from 'lucide-react';
import { SdvShopBtn } from './SdvShopShell';

const cropName = (id: string) => CROPS[id as CropId]?.name ?? id;

/** What the day does to whoever goes down, in one line each. */
export function TodayInTheCave({ state }: { state: CaveSnapshot }) {
  const omen = caveOmen(state.today?.omen);
  const sky = state.today?.sky ? CAVE_SKIES[state.today.sky] : null;
  const meal = caveDish(state.account.meal);
  return (
    <div className="cave-today" aria-label="Hôm nay trong hang">
      {omen ? (
        <p>
          <MoonStar size={14} aria-hidden="true" />
          <span>
            <strong>Điềm báo · {omen.name}:</strong> {omen.good}, nhưng {omen.bad}.
          </span>
        </p>
      ) : null}
      {sky ? (
        <p>
          <CloudSun size={14} aria-hidden="true" />
          <span>
            <strong>{sky.name} ở Biên Hòa:</strong> {sky.text}.
          </span>
        </p>
      ) : null}
      <p>
        <Soup size={14} aria-hidden="true" />
        <span>
          {meal ? (
            <>
              <strong>Mang theo {meal.name}:</strong> {meal.text}
            </>
          ) : (
            'Chưa nấu món nào. Ghé bếp lửa nếu trong kho có nông sản hoặc cá.'
          )}
        </span>
      </p>
    </div>
  );
}

/** What this expedition goes under, small enough for the card. */
export function TripDay({ trip }: { trip: CaveTripView }) {
  const [omen, dish] = [caveOmen(trip.omen), caveDish(trip.dish)];
  const sky = trip.sky ? CAVE_SKIES[trip.sky] : null;
  return (
    <div className="cave-day-chips" aria-label="Điều đang tác động tới chuyến đi">
      {omen ? <em title={`${omen.good}, nhưng ${omen.bad}.`}>{omen.name}</em> : null}
      {sky ? <em title={sky.text}>{sky.name}</em> : null}
      {dish ? <em title={dish.text}>{dish.name}</em> : null}
    </div>
  );
}

/** The pot over the camp fire: one meal at a time, from one's own store. */
export function CaveKitchen({
  state,
  busy,
  onCook,
}: {
  state: CaveSnapshot;
  busy: boolean;
  onCook: (dish: DishId) => void;
}) {
  const { pantry = {}, meal } = state.account;
  return (
    <>
      <div className="sdv-section-label">
        <span>Bếp lửa trại</span>
        <span>Mỗi chuyến ăn một món, có tác dụng tới lúc về</span>
      </div>
      <div className="sdv-grid-2">
        {CAVE_DISHES.map((d) => {
          const enough = canCook(d, pantry);
          const ready = meal === d.id;
          return (
            <article key={d.id} className={`sdv-tile ${ready ? 'is-equipped' : enough ? 'is-ready' : ''}`}>
              <div className="sdv-tile-body">
                <div className="sdv-row-title">
                  <span>{d.name}</span>
                </div>
                <p className="sdv-row-desc">{d.text}</p>
                <div className="sdv-tags">
                  {Object.entries(d.crops).map(([id, n]) => (
                    <span key={id} className={`sdv-tag ${(pantry[id] ?? 0) >= n ? 'is-gold' : 'is-neutral'}`}>
                      {cropName(id)} {Math.min(pantry[id] ?? 0, 999)}/{n}
                    </span>
                  ))}
                  {d.fish ? (
                    <span
                      className={`sdv-tag ${(pantry.fish ?? 0) >= d.fish ? 'is-gold' : 'is-neutral'}`}
                      title="Lấy con nhỏ nhất. Cá đang cầm, cá yêu thích và cá trong bể không bị đụng tới."
                    >
                      <Fish size={10} aria-hidden="true" /> Cá bất kỳ {pantry.fish ?? 0}/{d.fish}
                    </span>
                  ) : null}
                </div>
                <div className="sdv-tile-foot">
                  <SdvShopBtn
                    size="xs"
                    block
                    variant={ready ? 'ghost' : enough && !meal ? 'buy' : 'ghost'}
                    disabled={busy || Boolean(meal) || !enough}
                    onClick={() => onCook(d.id)}
                  >
                    {ready
                      ? '✓ Đã nấu, chờ xuống hang'
                      : meal
                        ? 'Đang có món khác chờ ăn'
                        : enough
                          ? 'Nấu món này'
                          : 'Thiếu nguyên liệu'}
                  </SdvShopBtn>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <p className="sdv-row-desc">Nông sản lấy từ kho trang trại, cá lấy từ túi cá.</p>
    </>
  );
}

/** All that has been met down there. What has not is only hinted at. */
export function CaveBook({ state }: { state: CaveSnapshot }) {
  const lore = state.account.lore ?? emptyLore();
  const count = loreCount(lore);
  const line = (key: string, known: boolean, name: string, text: string, color?: string) => (
    <li key={key} className={known ? 'is-known' : ''}>
      {known ? <Check size={13} color={color} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
      <span>
        <strong>{known ? name : '???'}</strong> {text}
      </span>
    </li>
  );
  return (
    <>
      <div className="sdv-section-label">
        <span>Sổ Hang Ngọc</span>
        <span className="tabular">
          {count}/{LORE_SIZE}
        </span>
      </div>
      <p className="sdv-row-desc">
        Chép đủ cả sổ được danh hiệu “{LORE_TITLE.title}” và {LORE_TITLE.fame} danh tiếng.
      </p>
      <section className="cave-book">
        <h3>Kẻ canh thang máy · {lore.guardians.length}/6</h3>
        <ul>
          {CAVE_REGIONS.map(({ region, biome }) => {
            const known = lore.guardians.includes(region);
            const { title } = CAVE_TROPHIES[region - 1]!;
            return line(
              `g${region}`,
              known,
              guardianName(region),
              known ? `Danh hiệu “${title}”, tượng để trong căn hộ` : `Canh ${biome.name}`,
            );
          })}
        </ul>
        <h3>
          Quái · {lore.foes.length}/{LORE_FOES.length}
        </h3>
        <ul>
          {LORE_FOES.map((id) =>
            line(
              id,
              lore.foes.includes(id),
              LORE_FOE_NAMES[id],
              lore.foes.includes(id) ? '' : 'Chưa hạ được',
            ),
          )}
        </ul>
        <h3>
          Phản ứng hai hệ · {lore.reactions.length}/{REACTIONS.length}
        </h3>
        <ul>
          {REACTIONS.map((r) =>
            line(
              r.id,
              lore.reactions.includes(r.id),
              r.name,
              lore.reactions.includes(r.id)
                ? r.text
                : `Hai viên ${GEM_ELEMENTS[r.pair[0]].name}, hai viên ${GEM_ELEMENTS[r.pair[1]].name}`,
            ),
          )}
        </ul>
        <h3>
          Ngọc · {lore.gems.length}/{CAVE_GEMS.length}
        </h3>
        <ul>
          {GEM_ELEMENT_IDS.flatMap((e) =>
            CAVE_GEMS.filter((g) => g.element === e).map((g) => {
              const known = lore.gems.includes(g.id);
              return line(
                g.id,
                known,
                g.name,
                known ? gemText({ id: g.id, level: 1 }) : `Ngọc hệ ${GEM_ELEMENTS[e].name}`,
                GEM_ELEMENTS[e].color,
              );
            }),
          )}
        </ul>
      </section>
    </>
  );
}
