import { Fragment } from 'react';
import { useUi, isFarmRoomKind } from '../lib/store';

type Keys = [keys: string[], does: string];

/** Every key that does something in the room the player is in, grouped by what it is for. */
export function shortcutsFor(room: string): [string, Keys[]][] {
  const farm = isFarmRoomKind(room as never);
  const outdoors = room === 'town' || farm;
  const groups: [string, Keys[]][] = [
    [
      'Đi lại',
      [
        [['W', 'A', 'S', 'D'], 'Di chuyển'],
        [['Chuột phải'], 'Bấm để đi tới, giữ để lái'],
        ...(outdoors ? ([[['V'], 'Lên, xuống xe']] as Keys[]) : []),
        ...(room === 'ocean' ? [] : ([[['Ctrl'], 'Ngồi, đứng dậy']] as Keys[])),
      ],
    ],
    [
      'Tương tác',
      [
        [['E'], 'Làm việc ở chỗ đang đứng'],
        [['B'], 'Mở balo'],
        [['F'], 'Cất đồ đang cầm'],
        [['Q'], 'Biểu cảm'],
        ...(room === 'ocean' ? [] : ([[['P'], 'Giải quyết tại chỗ khi mắc']] as Keys[])),
        [['C'], 'Lau màn hình khi bị văng bẩn'],
        [['Enter'], 'Trò chuyện'],
      ],
    ],
  ];
  if (farm)
    groups.push([
      'Nông trại',
      [
        [['1', '4'], 'Xem, cuốc, tưới, liềm'],
        [['5', '8'], 'Hạt giống, bấm lại để đổi'],
        [['9'], 'Phân bón, bấm lại để đổi'],
        [['T'], 'Lên, xuống máy cày'],
        [['Space'], 'Máy cày: quét cả luống'],
        [['M'], 'Bản đồ nông trại'],
      ],
    ]);
  else if (room !== 'ocean' && room !== 'martial' && room !== 'cave')
    groups.push([
      'Chiến đấu',
      [
        [['J'], 'Đánh, giữ để đánh tiếp'],
        [['J'], 'Cung: giữ để kéo căng, thả để bắn'],
        [['K'], 'Đòn mạnh'],
        [['L'], 'Bí kíp (kiếm cao cấp nhất)'],
        [['X'], 'Thủ thế, thôi thủ thế'],
      ],
    ]);
  if (room === 'town' || room === 'ocean')
    groups.push([
      'Câu cá',
      [
        [['Space'], 'Quăng, giật, giữ để kéo'],
        [['Esc'], 'Nghỉ câu'],
      ],
    ]);
  groups.push([
    'Màn hình',
    [
      [['Cuộn'], 'Phóng to, thu nhỏ'],
      [['0'], 'Về cỡ 100%'],
    ],
  ]);
  return groups;
}

export function ShortcutHelp() {
  const room = useUi((s) => s.room.kind);
  return (
    <div className="help-popover" role="region" aria-label="Danh sách phím tắt">
      {shortcutsFor(room).map(([title, keys]) => (
        <section key={title}>
          <h4>{title}</h4>
          <dl>
            {keys.map(([names, does]) => (
              <Fragment key={does}>
                <dt>
                  {names.map((name, i) => (
                    <Fragment key={name}>
                      {i && /^\d$/.test(name) ? <span aria-label="đến">–</span> : null}
                      <kbd className="kbd">{name}</kbd>
                    </Fragment>
                  ))}
                </dt>
                <dd>{does}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
