# Quy chuẩn UI Brand Manager (Tiến, Dang Quan) và audit Store Manager

Nguồn: commit UI trên Web từ `b10db01` đến `bad3dbb` (Le Van Tien, Dang Quan), đối chiếu với code ở `bad3dbb`. Chỉ ghi điều có trong code; không đề xuất phong cách mới. Giai đoạn này chỉ đọc: chưa chạy trình duyệt, chưa sửa file nào ngoài tài liệu này.

Đường dẫn dưới đây tính từ `src/`.

---

## A. Quy chuẩn

### A.1 Component dùng chung

| Component | Mục đích | Props chính | Ví dụ dùng thật |
|---|---|---|---|
| `FormModal` (`components/FormModal.tsx`) | Hộp thoại giữa màn hình thay ngăn kéo. Tiêu đề và chân cố định, chỉ thân cuộn (`BODY_HEIGHT = calc(100vh - 220px)`, dòng 11). Nút Huỷ tự thêm (dòng 61); `footer` chỉ là nút chính. Bỏ `footer` thì không có chân (hộp chỉ xem). | `open`, `onClose`, `title`, `width=520`, `footer`, `cancelText="Huỷ"`, `closable`, `maskClosable`, `destroyOnHidden`, `testId`, `scrollBody=true` (`false` = thân cao cố định, nội dung tự chia vùng cuộn) | `roles/owner/ManagerAccounts.tsx:402-414` (form mời, khoá đóng khi `saving`); `roles/owner/BranchOperations.tsx:140`; `roles/branch/StaffTable.tsx:428,501` |
| `StickyTop` (`components/StickyTop.tsx`) | Khối đầu trang (tiêu đề + bộ lọc) cố định ở đầu vùng cuộn. Tràn sát mép (`margin: -24px -24px 0`, dòng 25) nên phụ thuộc padding 24 của `page` (`components/bits.tsx:6`). z-index 100. | `children`, `testId`, `onHeight(height)` | `ManagerAccounts.tsx:165-209`; `roles/owner/BranchPrices.tsx:352-396`; `roles/branch/OrderSearch.tsx:188-325` |
| `FillHeight` (`components/FillHeight.tsx`) | Cột nội dung cao ít nhất bằng vùng cuộn để chân phân trang luôn sát đáy (dòng 29). | `children`, `testId` | `ManagerAccounts.tsx:163`; `BranchPrices.tsx:351`; `OrderSearch.tsx:183` |
| `TableCard` + `useListPaging` (`components/ListPaging.tsx`) | Thẻ bảng giãn hết chiều cao, chân dính đáy gồm tổng số (trái) và phân trang (phải). `useListPaging(items, resetKey)` phân trang phía client, cỡ trang `[20, 50, 100]`, đổi `resetKey` thì về trang 1. | `TableCard`: `paging`, `unit`, `testId`, `loading`, `fixedSize` (BE phân trang cỡ cố định: ẩn ô đổi dòng/trang), `hint`, `children` | Client: `roles/owner/OptionGroups.tsx:44,130`; `BranchPrices.tsx:124,402-411`. Server: `ManagerAccounts.tsx:47-48,211` (`fixedSize`) |
| `PageHint` (`components/PageHint.tsx`) | Ghi chú màn dạng icon Info + bong bóng. Tự mở mỗi lần vào trang trừ khi bấm "Không hiện lại" (lưu `localStorage` khoá `fnb.hint.dismissed.<id>`, dòng 6). Nút: "Không hiện lại", "Đã hiểu". | `id`, `children` | Qua `TableCard hint`: `BranchPrices.tsx:407-410`, `roles/owner/ExtrasLibrary.tsx:120` |
| `PageHeader` (`components/bits.tsx:45`) | Tiêu đề trang: breadcrumb (nếu có), tiêu đề, mô tả, nút ở góc phải. Tiêu đề to (28px) khi `large` hoặc khi `LargeTitlesContext` bật (dòng 39,48-49). | `title`, `sub`, `extra`, `large` | `ManagerAccounts.tsx:166`; `Reports.tsx:124` (`large={false}` sau `GreetingTitle`) |
| `SectionTitle` (`bits.tsx:180`) | Tiêu đề nhỏ (15px) hoặc to nếu `large`; có `leading` (nút Quay lại bên trái). Không đọc context. | `title`, `sub`, `extra`, `leading`, `large` | `OrderSearch.tsx:189` (`large`); `OrderDetail.tsx:306,399` |
| `GreetingTitle` (`components/GreetingTitle.tsx`) | Dòng chào đầu trang Tổng quan: "Chào buổi sáng! <tên>". Admin hiện nhãn vai trò. | `now` | `roles/owner/Reports.tsx:123,189`; `roles/branch/ManagerDashboard.tsx:179`; `roles/admin/AdminOverview.tsx:5` |
| `AccountIdentity` (`components/AccountIdentity.tsx`) | Ô "Tài khoản": avatar icon nhân viên + tên (đậm) + email; `children` hiện dưới email. | `name`, `email`, `children` | `ManagerAccounts.tsx:238-240` |
| `ProductThumb` (`components/ProductThumb.tsx`) | Ảnh vuông nhỏ của món/combo, có icon thay thế khi chưa có/lỗi ảnh. | `url`, `size=36` | `BranchPrices.tsx:10` (import) |
| `BusinessSwitchLabel` (`components/BusinessSwitchLabel.tsx`) | Công tắc kèm chữ "Đang kinh doanh" / "Ngừng kinh doanh" (dòng 13, cứng). | `checked`, `children` | `roles/owner/CombosPage.tsx:11`; `ExtrasLibrary.tsx:11`; `MenuTable.tsx:5` |
| `EmptyState` (`bits.tsx:89`) | Trạng thái rỗng: icon, một câu, mô tả, nút chính. | `icon`, `title`, `description`, `action` / `actionNode` | `ManagerAccounts.tsx:224-229` |
| `branchTitle` (`lib/branchTitle.ts:2`) | Hàm thêm tiền tố "Chi nhánh", không lặp nếu tên đã có. | `(name) => string` | `ManagerAccounts.tsx:58,253,305`; `BranchPrices.tsx:335,365` |

Tiện ích đi kèm: `numericCell` (`bits.tsx:33`) canh phải số; `describeRangeFull` (`lib/reportFormat.ts:154`) khoảng ngày đủ năm; `StatCard large` (`bits.tsx:262`).

### A.2 Khuôn trang danh sách

Khuôn chuẩn (mẫu: `roles/owner/ManagerAccounts.tsx:163-285`, `BranchPrices.tsx:351-411`):

1. `FillHeight` bao ngoài cùng.
2. `StickyTop onHeight={setStickyHeight}` chứa: `PageHeader` (tiêu đề nằm NGOÀI card, dòng 164 ghi chú) rồi một `Card` bộ lọc (`borderRadius: 14`, padding 16). Hàng lọc: `Input.Search` (maxWidth 260-300), `Select` trạng thái, nút chính đẩy sang phải bằng `marginLeft: "auto"` (`ManagerAccounts.tsx:181-206`).
3. Bảng nằm trong `TableCard` (hoặc card tương đương): `<Table pagination={false} sticky={{ offsetHeader: stickyHeight }} size="middle">` (`ManagerAccounts.tsx:212-232`). Chân dính đáy: tổng số + phân trang.
4. Ghi chú màn: `hint` của `TableCard`, hiện thành icon Info cạnh tổng số (`ListPaging.tsx:57,85`); thay cho dòng chữ cuối bảng.
5. Trạng thái rỗng: có lọc/tìm → chuỗi "Chưa có … nào khớp"; chưa có dữ liệu → `EmptyState` kèm nút tạo (`ManagerAccounts.tsx:219-231`).
6. Đang tải: `loading` của `Table`; tổng số hiện "Đang tải…" khi `loading && total === 0` (`ListPaging.tsx:87`).
7. Lỗi tải: `showApiError(message.error, err, "Không tải được …")` (`ManagerAccounts.tsx:67`) hoặc `Alert` lỗi + nút "Thử lại" (`BranchPrices.tsx:398`).
8. Tab trong trang (Quản lý cửa hàng / Thu ngân & Pha chế) nằm trong card bộ lọc của `StickyTop` (`ManagerAccounts.tsx:171-179`).
9. Trạng thái dạng viên thuốc: nền/chữ lấy `palette.success|error`, `paperSubtle` (`ManagerAccounts.tsx:261-272`).

Màn Tổng quan: `GreetingTitle` rồi `PageHeader large={false}` (`Reports.tsx:123-124`), `StatCard large` (xem `ManagerDashboard.tsx:246`).

Header/sidebar: `RoleShell.tsx` dùng chung mọi vai trò (tên vai trò, ngày đủ thứ/ngày/tháng/năm dòng 19-24, avatar icon `IdCardLanyard`, chip chi nhánh dòng 59-83 cho Store Manager).

### A.3 Khuôn form

- Form tạo/sửa trong `FormModal`, `width` 420-460 cho form ngắn (`ManagerAccounts.tsx:402`; `StaffTable.tsx:428`), 720 cho hộp quản lý (`BranchOperations.tsx:140`).
- Nút chính ở `footer`, bên phải nút Huỷ. Nút submit gắn `form="<id>"` và `htmlType="submit"` (`ManagerAccounts.tsx:403`), disabled khi `!valid || saving`, có `loading`. Khi `saving`: khoá đóng (`closable`, `maskClosable`, `onClose` đều chặn; dòng 402).
- Chống bấm đúp: `useRef` cờ `inFlight` (`ManagerAccounts.tsx:389,396`).
- Validate: kiểm khi đổi hoặc `onBlur` (`touched`), ô lỗi dùng `status="error"` và dòng chú thích đỏ `palette.error.text` (`ManagerAccounts.tsx:408-409`). Nhãn ô qua `Field` (nhãn 12.5px, đậm, `textMuted`; dòng 451-457).
- Thành công: `message.success("Đã …")` (`ManagerAccounts.tsx:119,157`; `Branches.tsx:241,244`); việc quan trọng dùng `modal.success` kèm nội dung (`ManagerAccounts.tsx:337`).
- Lỗi: `showApiError(message.error, err, "Không … được …")`; kèm tải lại danh sách (`ManagerAccounts.tsx:90-99`).
- Thao tác nguy hiểm/đổi quan hệ: `modal.confirm` với `okText` cụ thể, `cancelText: "Huỷ"` (`ManagerAccounts.tsx:145-153`).
- Trình từng bước (wizard) chỉ cho món/combo, xem A.5.
- Ghi chú: trong Brand Manager vẫn còn `Modal` thường chưa chuyển sang `FormModal`: `roles/owner/CategoriesTable.tsx:286`, `OptionGroups.tsx:589`, `ExtrasLibrary.tsx:265`, `MenuTable.tsx:274`. Nghĩa là Brand Manager chưa đồng nhất hoàn toàn.

### A.4 Quy ước chữ và hiển thị

- Tên chi nhánh luôn có tiền tố "Chi nhánh", qua `branchTitle` (`lib/branchTitle.ts:2-3`). `RoleShell.tsx:58` tự lặp lại regex này. Chưa áp ở: `OrderSearch.tsx:55,198`, `OrderDetail.tsx:412` (màn dùng chung với Brand Manager).
- Tiền: `formatVnd` / `parseAmount` (`lib/reportFormat.ts:41,28`); BAN-GIAO mục 5 yêu cầu luôn đi qua hai hàm này. Có `money` ở `data.ts:15` (dùng trong `BranchMenu`, `BranchPriceList`).
- Ngày giờ: `formatDate` (`reportFormat.ts:69`), `formatDateTime` (`:74`); bộ chọn ngày `DD/MM/YYYY` (`ManagerDashboard.tsx:202`); khoảng ngày đủ năm `describeRangeFull`.
- Số: `toLocaleString("vi-VN")` (`ListPaging.tsx:87`); tổng số kèm đơn vị (`unit`): "món", "nhóm", "đơn".
- Phân trang: `showTotal` dạng `a–b / tổng` (`ListPaging.tsx:97`); cỡ trang `20 / 50 / 100`.
- Trạng thái tài khoản: "Hoạt động", "Bị khoá", "Chờ kích hoạt", "Đã huỷ lời mời" (`ManagerAccounts.tsx:25,272`); kinh doanh: "Đang kinh doanh" / "Ngừng kinh doanh".
- Thông báo: câu quá khứ "Đã …" cho thành công; lỗi "Không … được …".
- Nút hủy: "Huỷ" (mặc định `FormModal`).

### A.5 Chỉ dành cho Brand Manager (không áp sang vai trò khác)

- **Tiêu đề trang to + không breadcrumb**: bật theo vai trò, `isOwner = role === "owner"` (`router/RoleLayout.tsx:83`); breadcrumb tắt cho owner (dòng 84); `LargeTitlesContext.Provider value={isOwner}` (dòng 106).
- **Trình từng bước món**: `roles/owner/MenuTable.tsx:586-661` (3 bước: thông tin, ảnh và bán, tuỳ chọn và topping, cộng bước xem lại; `Steps` dòng 651); `ItemReview.tsx`.
- **Trình từng bước combo**: `roles/owner/ComboEditor.tsx:399-439`.
- **Xem trước POS**: `PosItemPreview.tsx` (doc dòng 8-12: thẻ món ở màn thu ngân), `ComboPosPreview.tsx` (dòng 24-29), `OptionPreview.tsx`. Đang mô phỏng app thu ngân, không tạo đơn.
- **Công tắc kinh doanh toàn chuỗi** (`BusinessSwitchLabel`, nghĩa "kinh doanh" của chuỗi).
- **Ảnh bìa chi nhánh (tải lên/gỡ)**, quản lý chi nhánh (`Branches.tsx`, `BranchOperations.tsx`), nhập menu từ ảnh/Excel (`MenuImport.tsx`, `MenuTable.tsx:274`).
- **Giá theo chi nhánh dạng ma trận** (`BranchPrices.tsx`).

Dùng chung được cho vai trò khác (không phải riêng Brand Manager): `FormModal` (đã dùng ở `roles/admin/*`, `roles/platform-staff/Businesses.tsx`, `roles/branch/StaffTable.tsx`), `StickyTop`, `FillHeight`, `TableCard`, `PageHint`, `AccountIdentity` (đã dùng ở `auth/PasswordResetRequests.tsx`), `GreetingTitle`.

---

## B. Audit Store Manager

Route gốc `/store-manager` (`router/routeConfig.tsx:75-76`); 12 màn khai báo ở `routeConfig.tsx:179-192`, thêm 1 redirect `cash-ledger → ledger` (dòng 181).

Cách đọc cột trạng thái: **Theo chuẩn** = đã dùng khuôn A; **Tiến đã sửa** = file có thay đổi trong `b10db01..bad3dbb` nhưng vẫn còn điểm lệch (ghi rõ); **Lệch** = chưa chạm, chưa theo khuôn.

| Route | File | Trạng thái | Điểm lệch (file:dòng) | Mức sửa |
|---|---|---|---|---|
| `dashboard` | `roles/branch/ManagerDashboard.tsx` | Tiến đã sửa (thêm `GreetingTitle`, `StatCard large`, `describeRangeFull`; diff 16 dòng) | Phụ đề tên chi nhánh chưa qua `branchTitle`: `:182` (`data?.branchName ?? "Chi nhánh"`). Tải lần đầu dùng `Skeleton` (`:234`), không có mẫu tương ứng ở Brand Manager. | Nhỏ |
| `branch-info` | `roles/branch/BranchInfo.tsx` | Tiến đã sửa (ảnh bìa chi nhánh, 2 card ngang, giờ mở cửa thứ Hai trước; +83 dòng) | `SectionTitle` nhỏ (`:131`) trong khi Brand Manager dùng tiêu đề to. Đang tải: `Spin` (`:117-123`). `branchTitle` đã dùng ở `:74`. | Nhỏ |
| `stations` | `roles/branch/Stations.tsx` | Lệch | Bọc `Card` + `SectionTitle` nhỏ (`:146-155`), không `StickyTop`/`FillHeight`/`TableCard`; `pagination={false}` (`:160`) nên không có chân tổng số. Nút "Thêm quầy" nằm ở `extra` của tiêu đề (`:150-153`). Hộp thoại dùng `Modal` + `footer={null}`, nút lưu nằm trong thân và `block` (`:288,334,391,458,496-513`) thay vì `FormModal`. Trạng thái rỗng là chuỗi thường (`:163`), không `EmptyState`. | Vừa (khung) + Vừa (3 hộp thoại) |
| `receipt` | `roles/branch/ReceiptSettings.tsx` | Tiến đã sửa (preview hoá đơn, wifi QR, mẫu đơn mới; +254 dòng) | Màn dạng form, không phải danh sách. `SectionTitle` nhỏ (`:131`). Nút "Lưu thay đổi"/"Huỷ thay đổi" nằm cuối card (`:220-234`). Đang tải: `Spin` (`:114-120`). Lỗi: `Alert` có "Thử lại" (`:100-112`). | Nhỏ |
| `orders` | `roles/branch/OrderSearch.tsx` (dùng chung Brand Manager, `scope="chain"`) | Tiến đã sửa, gần theo chuẩn: `FillHeight` (`:183`), `StickyTop` (`:188`), `SectionTitle large` (`:189`), `sticky offsetHeader` (`:357`) | Chân bảng/phân trang viết tay (`:341-399`), trùng với `TableCard` (`ListPaging.tsx:61-101`). Lời nhắc đơn chờ thanh toán dùng bộ riêng `awaitingHint.ts` (`:97-100,173-177`), không phải `PageHint`. Bộ lọc chi nhánh dùng `b.name` thô (`:198`), cột chi nhánh thô (`:55`) khi `isChain`. | Nhỏ (đã gần chuẩn); đổi sang `TableCard` là Vừa |
| `orders/needs-attention` | `roles/branch/AttentionOrders.tsx` | Lệch | `SectionTitle` nhỏ (`:148-159`), không `StickyTop`/`FillHeight`/`TableCard`. `Card` + bảng `pagination={false}` giới hạn 100 đơn, kèm dòng chữ "Hiện x/y đơn" (`:176-193`) thay vì phân trang. Rỗng là chuỗi (`:186`). Có nhúng `PendingRefunds` (`:195`). Nút "Làm mới" ở tiêu đề (`:154`). | Vừa |
| `refund-approvals` | `roles/branch/RefundApprovals.tsx` | Lệch | `SectionTitle` nhỏ (`:126`). `Card` + `Segmented` + `Table` với phân trang AntD (`pagination={{ pageSize: 20 }}`, `:142`), không `TableCard`. Hộp duyệt/từ chối dùng `Modal` với `okText`/`cancelText="Đóng"` (`:144-152`), không `FormModal`. | Vừa |
| `orders/:orderId` | `roles/branch/OrderDetail.tsx` (dùng chung Brand Manager) | Tiến đã sửa (nút Quay lại sang `leading`, `large={isChain}`; diff 21 dòng) | Tiêu đề to chỉ khi `isChain` (`:306,325,344,399`); Store Manager vẫn nhỏ. Nhãn "Số gọi" vs "STT đơn" tách theo `isChain` (diff). Tên chi nhánh thô (`:412`). | Nhỏ |
| `ledger` | `roles/branch/TransactionLedger.tsx` (`LedgerPanel` dùng chung Brand Manager) | Lệch | `SectionTitle` nhỏ (`:370`). Bảng `size="small"` trong `Card` padding 16 (`:319-339`); phân trang AntD, `hideOnSinglePage: true`, `showTotal: "n dòng"` (`:328-336`) thay vì chân `TableCard`. Không `StickyTop`/`FillHeight`. | Vừa. Có rủi ro: xem B.1 mục 4 |
| `menu` | `roles/branch/BranchMenu.tsx` | Lệch | `Card` bọc cả màn + `SectionTitle` nhỏ (`:279-280`). Ghi chú là `Alert` info (`:281-287`), không `PageHint`. `Input.Search` rồi `Tabs` (4 tab, `:288-303`) không phải `Table`. Ảnh món là `<img>` 40×40 thô (`:208`), không `ProductThumb`. Tiền qua `money` (`:3`) và `toLocaleString` (`:241`), không `formatVnd`. | Lớn (danh sách dựng bằng hàng tự viết trong tab, không phải `Table`) |
| `prices` | `roles/branch/BranchPriceList.tsx` | Lệch | `SectionTitle` nhỏ (`:46`), `Card` + `Input.Search` + `Table pagination={false}` (`:48-56`), không `StickyTop`/`TableCard`, không `hint`. Tiền qua `money` (`:6`). Màn Brand Manager tương ứng: `BranchPrices.tsx:351-411`. | Vừa |
| `staff` | `roles/branch/StaffTable.tsx` | Tiến đã sửa (2 hộp thoại sang `FormModal`: `:428,501`; +86 dòng) | Khung danh sách chưa đổi: `Card` + `SectionTitle` nhỏ (`:173-182`), dòng hạn mức tài khoản (`:183-205`), bộ lọc (`:207-216`), `Table pagination={false}` (`:222`), không `StickyTop`/`TableCard`. Ô tài khoản tự viết (`:229-238`) thay vì `AccountIdentity`; viên trạng thái tự viết trùng `ManagerAccounts.tsx:261-272` (`:244-257`). Tên chi nhánh thô: `:328`, `:470` (`StaffReasonModal.tsx:79` đã qua `branchTitle`). | Vừa |

### B.1 Chỗ cần thêm prop / sửa component chung (rủi ro cho Brand Manager)

1. **Tiêu đề to + bỏ breadcrumb cho Store Manager.** Cơ chế theo vai trò nằm ở `router/RoleLayout.tsx:83-84,106` (`isOwner`). `SectionTitle` (mọi màn Store Manager đang dùng) không đọc context, chỉ nhận `large` (`bits.tsx:180-205`), nên có hai hướng: (a) truyền `large` từng màn, không đổi component chung; (b) đổi `RoleLayout` thành `isOwner || role === "manager"` và chuyển màn sang `PageHeader`. Hướng (b) làm hiện/ẩn breadcrumb cho `PageHeader` ở Store Manager, và chạm file mà cả Admin/Platform Staff dùng. Rủi ro: `router/RoleLayoutTitles.test.tsx`, `layout/RoleShell.test.tsx`. Hiện không màn Store Manager nào dùng `PageHeader`, nên chưa có màn nào bị ảnh hưởng ngoài việc chuyển đổi.
2. **`TableCard` không cần thêm prop để dùng cho phân trang server** (`paging` là đối tượng chung; `OrderSearch`, `LEDGER_PAGE_SIZES` đều là `[20,50,100]`, `ListPaging.tsx:6,96`). Nhưng hành vi khác: `TableCard` luôn hiện chân; `TransactionLedger.tsx:334` dùng `hideOnSinglePage`. Chữ "Đang tải…" khác điều kiện (`OrderSearch.tsx:383` so với `ListPaging.tsx:87`). Nếu cần giữ hành vi cũ → thêm prop (ví dụ ẩn chân khi một trang): ảnh hưởng mọi chỗ dùng `TableCard` ở Brand Manager (`OptionGroups`, `CombosPage`, `ExtrasLibrary`, `BranchPrices`, `ManagerAccounts`) và `auth/PasswordResetRequests.tsx`.
3. **`BusinessSwitchLabel`** có chữ cứng "Đang kinh doanh / Ngừng kinh doanh" (`BusinessSwitchLabel.tsx:13`). Công tắc ở `BranchMenu` là còn bán/hết trong ngày của chi nhánh (BAN-GIAO mục 5, Menu chi nhánh); dùng lại sẽ sai nghĩa. Muốn dùng phải thêm prop nhãn: ảnh hưởng `CombosPage`, `ExtrasLibrary`, `MenuTable`.
4. **`LedgerPanel`** (`TransactionLedger.tsx:165`) được dùng ở `roles/owner/LedgerByBranch.tsx:108`. Mọi chỉnh khung bảng/phân trang trong `LedgerPanel` đổi luôn màn Brand Manager. Chỉ nên đổi phần ngoài (tiêu đề `:370`) nếu muốn tránh ảnh hưởng.
5. **`OrderSearch` và `OrderDetail`** dùng chung với Brand Manager qua `isChain`; đổi nhãn/tiền tố chi nhánh (`OrderSearch.tsx:55,198`, `OrderDetail.tsx:412`) ảnh hưởng cả hai vai trò; chỗ này đang chưa áp `branchTitle` cho cả hai.
6. **Không cần thêm prop**: `FormModal` (đã có `footer`, `cancelText`, `closable`, `maskClosable`, `destroyOnHidden`), `ProductThumb` (đã có `size`), `AccountIdentity` (ghép số điện thoại vào chuỗi email nếu cần), `PageHint`/`EmptyState`, `SectionTitle` (`large`, `leading`).
7. **Chuyển lời nhắc `awaitingHint` sang `PageHint`** (nếu muốn) đổi khoá lưu trữ (`fnb.orders.awaiting-hint.dismissed.<scope>` → `fnb.hint.dismissed.<id>`), người dùng đã bấm "Không hiện lại" sẽ thấy lại.

### B.2 Giới hạn của audit này

- Chưa chạy trình duyệt, chưa thử từng màn; "Lệch" dựa trên đọc code.
- Không rà các màn không có route riêng: `AttentionActions.tsx`, `PendingRefunds.tsx`, `ConfirmTransferModal.tsx`, `RefundSlip.tsx`, `AttentionWatcher.tsx`, `StaffReasonModal.tsx` (chỉ đối chiếu diff 3 dòng).
- Không đối chiếu từng chuỗi chữ ở mọi màn Brand Manager ngoài các mẫu đã trích.
