# Trang phục có chỉ số và biến hình

Trạng thái: biến hình đã có đủ ba nhân vật (Thiên Sứ Sáu Cánh, Võ Sĩ Bánh Bao, Đấu Sĩ Giấc Mơ), chờ người dùng chơi thử, không làm thêm nhân vật nào; trang phục chưa làm. Ấn chiêu, Binh Pháp và Tâm Hồn đã làm, xem [cave-expeditions.md](../cave-expeditions.md).

## Trang phục

| Bậc         | Ở đâu ra                           | Chỉ số                                              |
| ----------- | ---------------------------------- | --------------------------------------------------- |
| Thường      | cửa hàng như hiện nay              | không có                                            |
| Huyền thoại | trùm vùng rơi 3%, trùm thế giới 9% | một chỉ số, ví dụ thêm 6% sát thương đòn mạnh       |
| Duy nhất    | chỉ trùm thế giới, 1%              | một hiệu ứng riêng, mỗi máy chủ thấy rõ ai đang mặc |

- Chỉ tính trong hang và Điện Thủ Hộ. Võ đài và thử thách tuần không tính, để đấu với nhau vẫn công bằng.
- Tổng cộng không quá 15%. Đồ hiếm làm người chơi khác đi, không làm người chưa có bị bỏ lại.
- Chỉ số gắn vào món đồ, còn hình vẫn đổi được: mặc món này nhưng hiện hình món kia. Không ai phải xấu đi để mạnh hơn.
- Tủ đồ đang được một phiên khác sửa (`WardrobeTab.tsx`, `Outfits.tsx`, `wear.ts`…). Phải xong bên đó rồi mới gắn chỉ số.

## Biến hình

- Trùm rơi **Tâm Hồn** của một nhân vật (trùm vùng 0,001%, trùm thế giới 0,003%). Có rồi là của mình mãi.
- Trong hang, đầy nội lực thì bấm `V` để hóa thân 30 giây, hạ quái thì lâu hơn. Phím riêng nên bí kíp ở `L` không bị chậm vì phải phân biệt nhấn và giữ. Hết giờ trở lại, chờ 40 giây.
- Khi hóa thân: dáng đứng, dáng đi, ba đòn thường, một đòn mạnh, một tuyệt chiêu, nội tại và màn xuất hiện của riêng nhân vật đó; sức đánh lấy số lớn hơn giữa mức sàn của nhân vật và vũ khí đang cầm, không cộng hai số lại.
- Bấm `V` lần nữa trong lúc hóa thân: chiêu toàn bản đồ, mỗi lượt một lần.
- Ở thị trấn hóa thân được để khoe, không đánh được ai. (Chưa làm.)

### Hình lấy ở đâu

| Cách                                           | Được                                       | Mất                                                                     |
| ---------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------- |
| Mua gói Tripo, xuất mô hình kèm khung xương    | đẹp như ảnh mẫu                            | trả phí; váy, tay áo và tóc dài phải chỉnh tay vì mô hình đứng dang tay |
| Mô hình có giấy phép dùng tự do (VRoid, CC0)   | miễn phí, khớp sẵn với bộ động tác hiện có | khó tìm được nhân vật đúng ý                                            |
| Tự ghép từ thân, tóc, đồ sẵn có, thêm hiệu ứng | miễn phí, chắc chắn chạy                   | giống nhân vật thường mặc đồ lạ hơn là một nhân vật mới                 |

Nên thử một nhân vật trước khi mua dài hạn: xuất một mô hình, cho đi, chạy, đánh ở bốn hướng. Tay áo và váy không rách khi hạ tay xuống thì mới làm tiếp các nhân vật khác.

Người dùng chọn vay mượn mô hình mở trước, chưa mua. Đã thử 21 mô hình với động tác của game (26/12/2026, ngoài mã nguồn, chưa đưa vào game):

- [Open Source Avatars](https://github.com/ToxSam/open-source-avatars), loạt 100Avatars của Polygonal Mind: dùng được Mega Angel, Blue Pixie, Bao Samurai, Crowley, Lady Fawn, Dream Fighter, Cursed Amy. Khung xương khớp sẵn; phải tự thêm viền mực và chỉnh cỡ. Fire Eye bị hỏng mảnh vải, Ranchu đuôi cá không hợp động tác đi.
- [Mẫu VRoid bản beta](https://github.com/madjin/vrm-samples): cùng nét với nhân vật game nên giống thay áo hơn là hóa thân.
- Từng tệp đã tải đều tự ghi CC0. Chỉ nhận tệp ghi như vậy; bộ VIPE Heroes trong cùng danh mục đòi ghi công, không lấy.

Giấy phép: bản miễn phí của Tripo có điều khoản mâu thuẫn giữa các trang, nên chỉ dùng mô hình tạo bằng gói trả phí, và đọc lại điều khoản ngay trước khi mua. Không dùng nhân vật giống của game khác.

## Thứ tự nên làm

1. Thử một nhân vật biến hình, vì đây là phần chưa chắc làm được đẹp. Đã làm, cùng hai nhân vật còn lại.
2. Trang phục huyền thoại, sau khi tủ đồ ổn định.
3. Trang phục duy nhất.
