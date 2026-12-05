import { Button, Tabs } from "antd";
import { ScanLine } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "../../components/bits";
import MenuTable from "./MenuTable";
import CategoriesTable from "./CategoriesTable";

const IMPORT_PATH = "/brand-manager/menu/import";

/**
 * "Món & danh mục": gộp Menu toàn chuỗi và Danh mục món thành một trang hai tab. Tab nằm trong URL
 * (?tab=categories) nên F5, nút Back và link trực tiếp đều đúng; route cũ /menu/categories chuyển về đây.
 * Thanh tab nằm ở đầu Card của từng tab; nút "Nhập từ ảnh (AI)" cùng hàng với bộ lọc của tab Món.
 */
export default function MenuHub() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "categories" ? "categories" : "items";

  const tabs = (
    <Tabs
      activeKey={tab}
      onChange={(key) => setParams(key === "categories" ? { tab: "categories" } : {}, { replace: true })}
      items={[
        { key: "items", label: "Món" },
        { key: "categories", label: "Danh mục" },
      ]}
    />
  );

  const header = <PageHeader title="Món & danh mục" sub="Món và danh mục của cả chuỗi. Chi nhánh chỉ bán món chuỗi đang bật." />;

  return (
    <>
      {tab === "items" ? (
        <MenuTable
          embedded
          header={header}
          tabs={tabs}
          leadingActions={
            <Button icon={<ScanLine size={15} />} onClick={() => navigate(IMPORT_PATH)}>
              Nhập từ ảnh (AI)
            </Button>
          }
        />
      ) : (
        <CategoriesTable embedded header={header} tabs={tabs} />
      )}
    </>
  );
}
