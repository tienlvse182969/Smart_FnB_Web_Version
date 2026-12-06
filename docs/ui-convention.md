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

---

## C. Audit Platform Admin

Giai đoạn chỉ đọc, đối chiếu code hiện tại (đã gồm các thay đổi UI Store Manager chưa commit). Route gốc `/admin` (`router/routeConfig.tsx:73-79`); 8 màn ở `routeConfig.tsx:123-139`. Đường dẫn tính từ `src/`.

Cách đọc: **Theo chuẩn** = đã dùng khuôn A; **Đã sửa một phần** = có dùng một số component chuẩn nhưng còn điểm lệch; **Lệch** = chưa theo khuôn. "Chuẩn" ở đây là khuôn A.2/A.3 (FillHeight → StickyTop → TableCard, FormModal, EmptyState, tiêu đề to).

| Route | File | Trạng thái | Điểm lệch (file:dòng) | Mức sửa | Dùng chung với |
|---|---|---|---|---|---|
| `overview` | `roles/admin/AdminOverview.tsx` + `Kpis.tsx` | Đã sửa một phần: `GreetingTitle` (`:14`) và `StatCard large` (`Kpis.tsx:22-60`) giống Tổng quan Brand Manager | Hai khối dưới là `TenantsTable` và `SignupRequests` nhúng nguyên màn quản lý (`AdminOverview.tsx:16-23`): mỗi khối mang `Card` + `SectionTitle` + bảng + hộp thoại riêng, không có tiêu đề to. Lỗi tải KPI bị nuốt (`Kpis.tsx:16-19`, `.catch(() => undefined)`), hiện "…" mãi | Vừa (cần `embedded`, xem C.2) | `GreetingTitle`, `StatCard` (Brand Manager, Store Manager); nhúng `TenantsTable`, `SignupRequests` |
| `platform-revenue` | `roles/admin/PlatformRevenue.tsx` | Lệch (màn báo cáo, không phải danh sách) | `SectionTitle` nhỏ (`:36-40`); card bộ lọc không dính (`:41-63`); tải lần đầu `Skeleton` (`:66`), lỗi `Alert` (`:65`); hai bảng nhỏ trong `Card title` (`:101-111`, `:134-145`), `pagination={false}`; tỷ lệ % định dạng riêng (`:15`); `describeRange` không có năm ở đầu mốc (`:8`) | Nhỏ (tiêu đề to + giữ nguyên bố cục báo cáo, như Tổng quan Brand Manager `Reports.tsx`) | `ReportChart`, `useReportSection`, `StatCard` (cùng nhóm với báo cáo Brand Manager, Store Manager) |
| `billing` | `roles/admin/PlatformInvoices.tsx` | Lệch | `Card` + `SectionTitle` nhỏ + nút Làm mới ở tiêu đề (`:53-58`); bộ lọc `Space` ngoài card (`:59-62`); `Table` với phân trang AntD cỡ cố định (`:63-68`, `showSizeChanger: false`) thay vì `TableCard fixedSize`; trạng thái là `Tag` màu AntD (`:98-110`) chứ không phải `Chip`; hộp xác nhận là `Modal` có OK/Cancel mặc định (`:91`); không có `EmptyState`; link `?status=` đọc từ URL (`:23-26`) | Vừa | Không |
| `signups` | `roles/admin/SignupRequests.tsx` | Lệch | `Card` + `SectionTitle` nhỏ (`:161-165`); lọc `Select` + `Input.Search` (`:170-192`); `Table` phân trang AntD (`:193-215`), rỗng là chuỗi (`:214`); khi chọn "Đã duyệt" thì thay bằng bảng khác `AwaitingActivationTable` có phân trang riêng (`:193`, `platform-staff/AwaitingActivation.tsx:46-55`); `FormModal` chi tiết (`:261`) đúng chuẩn nhưng `Modal` thường ở `:428`, `:505`; nhúng vào Tổng quan (`AdminOverview.tsx:21`) | Lớn (một component phục vụ 3 chỗ, 2 bảng, WorkQueue chỉ Staff) | **Platform Staff** cùng file (`isStaff`, `:51-53`); nhúng `AdminOverview`; dùng `WorkQueue`, `AwaitingActivation` của thư mục `platform-staff` (`:1`, `:30`) |
| `tenants` | `roles/admin/TenantsTable.tsx` | Lệch | `Card` + `SectionTitle` nhỏ (`:56-60`); `Input.Search` (`:61-69`); `Table` phân trang AntD (`:70-86`), rỗng là chuỗi (`:84`); chi tiết là `FormModal` (`:105`) đúng chuẩn; 4 hộp thao tác là `Modal` + `footer={null}` (`:242`, `:274`, `:313`, `:374`); nhúng vào Tổng quan (`AdminOverview.tsx:17`) | Lớn (cùng lý do `signups`) | Nhúng `AdminOverview`; gần như bản sao của `platform-staff/Businesses.tsx` (cùng cột, `Field`, `SubscriptionChip`) |
| `plans` | `roles/admin/PlansTable.tsx` | Lệch | `Card` + `SectionTitle` nhỏ, nút Thêm gói ở tiêu đề (`:43-52`); `Table pagination={false}` (`:57`); không `TableCard`; `FormModal` thêm/sửa (`:228`) đúng chuẩn; trạng thái `Chip` (`:72`) | Vừa (bảng ít dòng; không cần phân trang) | Gần như bản sao chỉ-đọc ở `platform-staff/PlatformStaffPlans.tsx` |
| `staff` | `roles/admin/PlatformStaffAccounts.tsx` | Lệch (xa chuẩn nhất) | Không dùng `SectionTitle`/`PageHeader`: `Typography.Title level={4}` + `Space` (`:54-56`); `Card` không padding chuẩn (`:52`); `Table` phân trang AntD `pageSize: 10` (`:57`); cột email thô, không `AccountIdentity` (`:58`); trạng thái `Tag` màu (`:59`); nút thao tác `Button` thường, không `ActionButton` (`:62`); hộp "Tạo Platform Staff" là `Modal` với `Input` chỉ có placeholder, không nhãn (`:75-78`); toàn bộ gọi `request` trực tiếp trong component (`:23-30`) | Vừa | `RemoveAccountModal` (cũng ở Brand Manager `ManagerAccounts.tsx`, Store Manager `StaffTable.tsx`) |
| `password-reset-requests` | `auth/PasswordResetRequests.tsx` | Theo chuẩn (đã làm theo khuôn A.2) với 2 điểm lệch | Đã có `FillHeight` / `StickyTop` / `PageHeader` / `TableCard` / `AccountIdentity` / `EmptyState` (`:123-153`). Lệch: `PageHeader` không `large` nên Admin vẫn tiêu đề nhỏ vì chỉ Brand Manager bật theo vai trò (`:125`, `router/RoleLayout.tsx:83,106`); Admin còn hiện breadcrumb "Nhân sự / …" (`RoleLayout.tsx:84`); hộp xử lý là `Modal` + `footer={null}` (`:154`) | Nhỏ | **Platform Staff** và **Brand Manager** (cùng một file, route `password-reset-requests` ở cả 3 vai trò: `routeConfig.tsx:138,145,171`) |

### C.1 Tiêu đề (Admin)

| Màn | Đang dùng | Breadcrumb |
|---|---|---|
| overview | `GreetingTitle` (`AdminOverview.tsx:14`) | Không (không dùng `PageHeader`) |
| platform-revenue, billing, signups, tenants, plans | `SectionTitle` nhỏ, không `large` | Không (chỉ `PageHeader` mới hiện breadcrumb, `bits.tsx:62-66`) |
| staff | `Typography.Title level={4}` (không phải component chung) | Không |
| password-reset-requests | `PageHeader` (nhỏ) | Có, "Nhân sự / Yêu cầu đặt lại mật khẩu" (nhóm `staff` có ở Admin, `routeConfig.tsx:117`; Staff không có nhóm nên không hiện) |

Đề xuất tiêu đề to giống Brand Manager mà **không sửa RoleLayout** (cách (a), như Store Manager): truyền `large` cho từng `SectionTitle` ở 5 màn trên; `staff` đổi `Typography.Title` thành `SectionTitle large` kèm `extra` là nút Tạo tài khoản; `password-reset-requests` truyền `large` cho `PageHeader` (prop có sẵn, `bits.tsx:45`, vô hại với Brand Manager vì đang bật theo vai trò). Breadcrumb ở `password-reset-requests` của Admin vẫn hiện: muốn bỏ thì hoặc đổi sang `SectionTitle large` (cũng không sửa RoleLayout), hoặc sửa `RoleLayout.tsx:84` (`!isOwner` → thêm Admin): chỉ cần khi giữ `PageHeader`. Sửa RoleLayout là **không bắt buộc**.

### C.2 Chỗ cần thêm prop / sửa component chung (rủi ro cho hai vai trò đã xong)

1. **`embedded` cho `TenantsTable` và `SignupRequests`.** Hai màn này vừa là route riêng vừa là khối trong Tổng quan (`AdminOverview.tsx:16-23`). Đưa chúng vào `FillHeight`/`StickyTop`/`TableCard` thì khối trong Tổng quan sẽ giãn full chiều cao và dính đầu trang, sai chỗ. Cần prop `embedded` (tiền lệ: `MenuTable.tsx:36` có `embedded` cho khung trong trang Món & danh mục). Chỉ chạm Admin/Staff; test cần xem: `AdminOverview.test.tsx`, các test `SignupRequests`/`TaxCodeWarning`.
2. **`SignupRequests` dùng chung Admin ↔ Staff qua `isStaff`** (`:51-53`) và nhúng `WorkQueue` + `AwaitingActivationTable` từ `platform-staff/`: đổi khung phải kiểm cả hai vai trò; `AwaitingActivationTable` có bảng + phân trang riêng nên cần gộp chân `TableCard` để không có hai chân.
3. **`adminUi.tsx` → `Chip`** được import bởi màn Brand/Store Manager (`branch/OrderDetail.tsx:41`, `OrderSearch.tsx:20`, `RefundApprovals.tsx:14`, `TransactionLedger.tsx:17`) và `auth/PasswordResetRequests.tsx:16`. Không đổi chữ ký/giao diện `Chip` khi sửa Admin. `RegistrationChip`, `SubscriptionChip`, `Field` chỉ Admin/Staff dùng.
4. **`AccountIdentity`** (`components/AccountIdentity.tsx`) yêu cầu `name` và `email`; màn `staff` (Admin) chỉ có email. Dùng được nếu truyền email cho cả hai chỗ (hiện trùng chữ), còn không thì phải làm `name` tuỳ chọn: thêm prop vào component chung, ảnh hưởng Brand Manager (`ManagerAccounts.tsx`), Store Manager (`StaffTable.tsx`), `PasswordResetRequests` → cần quyết định.
5. **`TableCard`** dùng được cho phân trang BE cỡ cố định bằng `fixedSize` (mẫu `ManagerAccounts.tsx:48,211`), không cần prop mới cho `billing`, `signups`, `tenants`, `businesses`. Đổi sang đây là bỏ phần hiển thị "ẩn khi một trang" của AntD (chân luôn hiện).
6. **`RemoveAccountModal`** dùng chung 3 vai trò: không động tới khi làm `staff`.
7. **`FormModal`** đủ cho 8 hộp `Modal` thường (`PlatformInvoices:91`, `PlatformStaffAccounts:75`, `SignupRequests:428,505`, `TenantsTable:242,274,313,374`, `PasswordResetRequests:154`), không cần prop mới (đã có `footer`, `cancelText`, `closable`, `maskClosable`, `destroyOnHidden`).
8. **`RoleLayout`/`LargeTitlesContext`: không phải sửa** (xem C.1).

### C.3 Quy ước chữ riêng của nền tảng (Admin)

| Khái niệm | Đang viết | Nơi | Không nhất quán |
|---|---|---|---|
| Trạng thái thuê bao | "Hoạt động" / "Tạm ngưng · chỉ đọc" / "Hết hạn · chỉ đọc" | `roles/admin/adminUi.tsx:38-41` | Nút ở chi tiết viết "Tạm ngưng (chỉ đọc)" (`TenantsTable.tsx:196`): đổi dấu "·" thành ngoặc; ô KPI chỉ ghi "Tạm ngưng" / "Hết hạn" (`Kpis.tsx:56,59`) |
| Hồ sơ đăng ký | Chip: "Chờ duyệt" / "Đã duyệt" / "Đã kích hoạt" / "Bị từ chối" (`adminUi.tsx:23-28`) | `SignupRequests.tsx:34-42`, `Kpis.tsx:44` | Bộ lọc ghi "Đã duyệt · chờ kích hoạt" (`SignupRequests.tsx:37`) còn Chip chỉ "Đã duyệt"; KPI ghi "chờ kích hoạt" |
| Dùng thử | "dùng thử" (`Kpis.tsx:38`, `PlatformRevenue.tsx:91,147,149`) | | Mô tả màn Hồ sơ viết tiếng Anh thường "trial" (`SignupRequests.tsx:164`); mã gói `TRIAL` hiển thị "Miễn phí 14 ngày" (`SignupRequests.tsx:436`) |
| Hoá đơn thuê bao | "Chưa thanh toán" / "Đã thanh toán" / "Đã huỷ / thất bại" / "Cần xem xét" | `PlatformInvoices.tsx:12-17,98-110` | Nơi khác nói "chưa trả" / "cần đối chiếu" (`Kpis.tsx:49`; tiêu đề hộp `PlatformInvoices.tsx:91`); trạng thái dùng `Tag` AntD màu gold/green/red, trong khi hồ sơ/thuê bao dùng `Chip` |
| Chính tả dấu | "hoá đơn", "khoá", "huỷ" | Hầu hết Admin, Brand/Store | "hóa đơn" ở `SignupRequests.tsx:333` (và `owner/MyPlan.tsx:481,484`); "Khóa / Mở khóa / Đã khóa" ở `PlatformStaffAccounts.tsx:45,59,62` |
| Tài khoản Platform Staff | "Hoạt động" / "Chờ xác nhận" / "Đã khóa" (`PlatformStaffAccounts.tsx:59`) | | Các vai trò khác: "Hoạt động" / "Chờ kích hoạt" / "Bị khoá" (`ManagerAccounts.tsx:25`) |
| Tên màn | Sidebar "Doanh nghiệp", "Hồ sơ đăng ký", "Hoá đơn thuê bao" (`routeConfig.tsx:126,129,135`) | | Tiêu đề màn "Doanh nghiệp thuê bao" (`TenantsTable.tsx:58`) khác nhãn sidebar |
| Tiền, ngày | `formatVnd`, `formatDateTime`, `dateLabel` (Admin dùng đúng, không còn `money`) | | `PlatformRevenue.tsx:15` tự định dạng phần trăm; không phải lỗi, chỉ ghi nhận |
| Dấu chấm giữa chữ | " · " ngăn cách thông tin (`adminUi.tsx:38`, `PlansTable.tsx:68-69`) | | Một số chỗ dùng "—" làm dấu ngăn (`AwaitingActivation.tsx:13-15`: "Đã thanh toán — đang kích hoạt") |

---

## D. Audit Platform Staff

Route gốc `/platform-staff` (`routeConfig.tsx:73-79`); 4 màn ở `routeConfig.tsx:141-146`. Không có "Tổng quan" riêng: màn đầu là Hồ sơ đăng ký (`WorkQueue` đóng vai tổng quan).

| Route | File | Trạng thái | Điểm lệch (file:dòng) | Mức sửa | Dùng chung với |
|---|---|---|---|---|---|
| `signups` | `roles/admin/SignupRequests.tsx` (+ `platform-staff/WorkQueue.tsx`, `AwaitingActivation.tsx`) | Lệch | Như `signups` ở mục C; thêm: `WorkQueue` là 3 ô viền tự vẽ (`WorkQueue.tsx:50-80`), nút "Thử lại" lồng trong ô số (`:70-74`), liên kết đi `/platform-staff/password-reset-requests?status=PENDING` (`:67`); `AwaitingActivationTable` dùng `Tag` màu cho link/QR (`AwaitingActivation.tsx:20-22,62`), phân trang AntD (`:53`), rỗng là chuỗi (`:55`) | Lớn (chung với Admin) | **Admin** cùng file (`isStaff`) |
| `businesses` | `roles/platform-staff/Businesses.tsx` | Lệch | `Card` + `SectionTitle` nhỏ (`:94-95`); `Input.Search` ngoài card (`:96`); `Table` phân trang AntD (`:97`), rỗng chuỗi (`:97`); `FormModal` chi tiết (`:107`) đúng chuẩn; cột "x/y" tự ghép `${used}/${limit ?? …}` (`:103-104`) khác `usageLabel` của Admin (`TenantsTable.tsx:127-129`); trạng thái thanh toán hiện thẳng mã tiếng Anh `{checkout.status}` (`:147`) | Vừa | Gần như bản sao `admin/TenantsTable.tsx` (`SubscriptionChip`, `Field`, `dash`, `dateLabel` từ `admin/adminUi.tsx:9`) |
| `plans` | `roles/platform-staff/PlatformStaffPlans.tsx` | Lệch (nhẹ) | `Card` + `SectionTitle` nhỏ (`:46-47`); `Table pagination={false}` (`:68`) | Nhỏ | Bản chỉ-đọc của `admin/PlansTable.tsx`; cột và `Chip` trạng thái giống (`:81`) |
| `password-reset-requests` | `auth/PasswordResetRequests.tsx` | Theo chuẩn (như mục C) | Cùng điểm lệch: `PageHeader` nhỏ (`:125`), `Modal` thường (`:154`); Staff không có nhóm sidebar nên không hiện breadcrumb | Nhỏ | **Admin**, **Brand Manager** |

### D.1 Tiêu đề (Staff)

Cả 3 màn riêng của Staff dùng `SectionTitle` nhỏ (`Businesses.tsx:95`, `PlatformStaffPlans.tsx:47`, `SignupRequests.tsx:162`); không màn nào có breadcrumb. Đề xuất: `SectionTitle large` từng màn (cách (a)); không cần sửa RoleLayout. `SignupRequests` dùng chung với Admin nên một thay đổi `large` áp cho cả hai.

### D.2 Chỗ cần thêm prop / sửa component chung

Như C.2 (mục 1, 2, 3, 5, 7). Riêng Staff:
1. `Businesses.tsx` và `PlatformStaffPlans.tsx` là bản sao của `TenantsTable.tsx` và `PlansTable.tsx` (khác quyền, cùng bố cục). Chưa có component chung: sửa khung phải sửa hai nơi để hai vai trò khỏi lệch; không tạo component mới nếu chưa được duyệt.
2. `WorkQueue` chỉ Staff dùng (render trong `SignupRequests` khi `isStaff`, `:167`); đổi nó không ảnh hưởng Admin.
3. Tránh phụ thuộc chéo thư mục: màn Admin import `platform-staff/WorkQueue` và `AwaitingActivation` (`SignupRequests.tsx:1,30`); `platform-staff/*` lại import `admin/adminUi` (`Businesses.tsx:9`, `PlatformStaffPlans.tsx:10`). Chỉ ghi nhận.

### D.3 Quy ước chữ riêng của nền tảng (Staff)

Cùng bảng C.3 (dùng chung `adminUi.tsx`). Riêng Staff:
- Trạng thái thanh toán nền tảng: hiện nguyên mã BE `PENDING` / `NEEDS_REVIEW` / … ở "Lịch sử thanh toán nền tảng" (`Businesses.tsx:147`), trong khi Admin dịch sang tiếng Việt ở `PlatformInvoices.tsx:98-110` (`InvoiceStatus`).
- Chữ QR kỳ đầu: "Đã thanh toán — đang kích hoạt" / "Thanh toán lệch — chờ Admin xác nhận" / "Đã tạo QR, chưa thanh toán" / "Chưa tạo QR" (`AwaitingActivation.tsx:12-17`): đúng nghĩa nhưng khác nhóm từ với hoá đơn Admin ("Cần xem xét", "Chưa thanh toán").
- "hóa đơn PayOS" ở `Businesses.tsx:129` (dấu cũ) so với "hoá đơn" chuẩn.
- Tên màn: sidebar "Doanh nghiệp" nhưng tiêu đề "Doanh nghiệp thuê bao" (`Businesses.tsx:95`).
- Cột "Chi nhánh/Tài khoản" của Staff luôn hiện "x/y" còn Admin chỉ hiện "x" khi gói không có hạn mức (`TenantsTable.tsx:127-129`).

---

## E. Việc phụ: Topping có bị lỗi "tắt xong biến mất khỏi danh sách đang lọc" không

**Kết luận: Không bị.** Lý do:
- Màn Topping không có bộ lọc trạng thái nào (chỉ `PageHeader`, nút Thêm, bảng): `roles/owner/ExtrasLibrary.tsx:94-107` (không có `Select`/`Segmented`/`Input.Search`).
- `load()` luôn nạp toàn bộ topping (`ExtrasLibrary.tsx:35-46`, `extrasApi.listExtras` không truyền cờ lọc, `api/modules/extras/real.ts:20-22`) và BE trả cả topping đã tắt (`BE: modules/menu/menu-extras.service.ts:76`, `findMany({ where: { chainId } })`, không lọc `isActive`).
- Sau khi bật/tắt, gọi lại `load()` (`ExtrasLibrary.tsx:62` và `:86`) và dòng tắt vẫn hiện, chỉ mờ đi (`opacity: row.isActive ? 1 : 0.5`, `:142`), công tắc vẫn bật lại được.
- Hai màn kia lỗi vì có bộ lọc "Đang bán": Món lọc phía BE (`MenuTable.tsx:71`), Combo lọc phía client (`CombosPage.tsx:63-66`); đã xử lý ở Record of Changes No. 56.

### Giới hạn (C, D, E)
- Đọc code, chưa mở trình duyệt, chưa chạy test.
- Không rà `ActivationScreen`, trang đăng ký/đăng nhập (không thuộc 2 vai trò sau đăng nhập), `RemoveAccountModal`, `useReportSection`.
- Số dòng lấy từ working tree hiện tại (đang ở `feat/ui-sync-store-manager`).

### C.4 Đã áp cho Platform Admin (lượt UI 3)

- Cả 8 màn dùng `SectionTitle large`; `password-reset-requests` đổi từ `PageHeader` sang `SectionTitle large` (không còn breadcrumb), không sửa `RoleLayout`.
- Danh sách theo khuôn A.2: `plans`, `billing`, `staff`, `signups`, `tenants` (`TableCard`, phân trang BE cỡ cố định dùng `fixedSize`). `platform-revenue` giữ bố cục báo cáo; `overview` giữ nguyên, hai khối nhúng truyền `embedded`.
- `TenantsTable` và `SignupRequests` có prop `embedded` (mặc định false): `true` = thẻ nhỏ như cũ (Tổng quan Admin).
- `AccountIdentity`: `name` tuỳ chọn; không có thì email là dòng chính, không dòng phụ (dùng ở `staff`).
- Các hộp `Modal` thường ở 5 màn Admin và `password-reset-requests` đã chuyển `FormModal`.
- Tách hàm dùng chung: `lib/platformInvoiceStatus.ts` (nhãn trạng thái hoá đơn thuê bao), `lib/usageLabel.ts` (hiển thị hạn mức). Chưa áp cho Platform Staff (`Businesses.tsx`, `PlatformStaffPlans.tsx`).
- Chữ: "Khoá / Bị khoá / Hoá đơn", "Chờ kích hoạt", "dùng thử", "Tạm ngưng · chỉ đọc".
- Còn lại: khi lọc "Đã duyệt" ở `signups`, `AwaitingActivationTable` vẫn có bảng và phân trang riêng (bọc `Card`, chưa gộp vào `TableCard`); `REGISTRATION_STATUS_TEXT` ("Đã từ chối") khác chip ("Bị từ chối"); `Businesses.tsx:147` còn hiện mã trạng thái tiếng Anh. Ba việc này thuộc lượt Platform Staff.

### C.5 / D.4 Đóng phase Platform Admin và Platform Staff (lượt UI 4)

Đã áp thêm:
- **Platform Staff:** `businesses` (`FillHeight` + `StickyTop` + `TableCard fixedSize`, hạn mức qua `lib/usageLabel`, lịch sử thanh toán qua `InvoiceStatusTag`, hết lỗi hiện mã `PENDING`/`NEEDS_REVIEW`); `plans` (khuôn danh sách, tiêu đề to); `password-reset-requests` và `signups` đã xong từ lượt Admin.
- **`AwaitingActivationTable`** (lọc "Đã duyệt" ở `signups`, cả Admin và Staff): nằm trong `TableCard fixedSize` khi truyền `stickyHeight`; khối nhúng ở Tổng quan không truyền nên giữ như cũ.
- **Nhãn trạng thái hoá đơn/thanh toán thuê bao:** một nơi, `lib/platformInvoiceStatus.ts` (chữ) + `roles/admin/InvoiceStatusTag.tsx` (màu), Admin (`PlatformInvoices`) và Staff (`Businesses`) dùng chung.
- **Chữ:** "hoá đơn", "vô hiệu hoá", "Bị từ chối" (`REGISTRATION_STATUS_TEXT`, khớp chip).
- **`SectionTitle large`** render thẻ `h1` (margin 0, kích cỡ/đậm/dãn dòng giữ nguyên), nên mọi màn tiêu đề to (Brand Manager, Store Manager, Admin, Staff) đều có một `h1`; không `large` vẫn `div`.

Còn lại (ngoài phạm vi các lượt đã làm):
- Màn Staff `signups` hiện `WorkQueue` dưới khối dính, không dính theo.
- Hộp chi tiết `businesses` của Staff là `FormModal` không có footer (nhiều hành động nằm trong thân hộp); chưa tách thành các hộp riêng.
- `Chip` (`roles/admin/adminUi.tsx`) và `Tag` màu của `AwaitingActivation` (link, QR kỳ đầu) chưa thống nhất; chưa đổi vì `Chip` dùng chung với Brand/Store Manager.
- Chữ QR kỳ đầu dùng dấu "—" ngăn ("Đã thanh toán — đang kích hoạt") khác kiểu " · " ở nơi khác.
- Màn Brand Manager còn vài `Modal` thường (mục A.3).
