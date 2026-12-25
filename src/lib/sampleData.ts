import { Chunk, Collection, DocFile } from '@/types';
import { normalizeText } from './vietnamese';

export interface BuiltInDataset {
  collections: Collection[];
  files: DocFile[];
  chunks: Chunk[];
}

const NOW = 1766640000000;

function makeChunk(
  collectionId: string,
  fileId: string,
  fileName: string,
  loc: string,
  text: string,
  index: number
): Chunk {
  return {
    id: `${fileId}_c${index}`,
    collectionId,
    fileId,
    fileName,
    loc,
    text,
    norm: normalizeText(text),
    index,
  };
}

export function getBuiltInData(): BuiltInDataset {
  const col1: Collection = {
    id: 'builtin_vn',
    name: 'Kiến thức chung & VN',
    description: 'Bộ đề mẫu tóm tắt Lịch sử, Địa lý và Kiến thức chung Việt Nam',
    color: '#2563eb',
    isBuiltIn: true,
    createdAt: NOW,
  };

  const col2: Collection = {
    id: 'builtin_office',
    name: 'Tin học văn phòng',
    description: 'Sổ tay tra cứu nhanh hàm Excel và phím tắt phổ biến',
    color: '#059669',
    isBuiltIn: true,
    createdAt: NOW + 1,
  };

  const file1Lines = [
    [
      'Mục 1',
      'Thủ đô của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam là Hà Nội. Hà Nội nằm ở vùng Đồng bằng sông Hồng và là trung tâm chính trị, văn hóa, khoa học lớn của cả nước.',
    ],
    [
      'Mục 2',
      'Đỉnh Fansipan nằm trên dãy Hoàng Liên Sơn, tỉnh Lào Cai, có độ cao 3.143 m, được mệnh danh là "Nóc nhà Đông Dương" và là đỉnh núi cao nhất Việt Nam.',
    ],
    [
      'Mục 3',
      'Việt Nam có đường bờ biển dài khoảng 3.260 km, trải dài từ Móng Cái (Quảng Ninh) đến Hà Tiên (Kiên Giang), giáp Biển Đông.',
    ],
    [
      'Mục 4',
      'Ngày Quốc khánh nước Việt Nam là ngày 2 tháng 9 năm 1945, khi Chủ tịch Hồ Chí Minh đọc bản Tuyên ngôn Độc lập tại Quảng trường Ba Đình, Hà Nội.',
    ],
    [
      'Mục 5',
      'Chiến thắng Điện Biên Phủ diễn ra ngày 7 tháng 5 năm 1954, kết thúc thắng lợi cuộc kháng chiến chống thực dân Pháp. Đại tướng Võ Nguyên Giáp là Tổng chỉ huy chiến dịch.',
    ],
    [
      'Mục 6',
      'Chiến dịch Hồ Chí Minh lịch sử kết thúc vào ngày 30 tháng 4 năm 1975, giải phóng hoàn toàn miền Nam, thống nhất đất nước.',
    ],
    [
      'Mục 7',
      'Sông Mekong khi chảy vào lãnh thổ Việt Nam chia thành hai nhánh chính là sông Tiền và sông Hậu, tạo nên Đồng bằng sông Cửu Long màu mỡ.',
    ],
    [
      'Mục 8',
      'Hội nghị thành lập Đảng Cộng sản Việt Nam diễn ra từ ngày 6 tháng 1 đến ngày 7 tháng 2 năm 1930 tại Cửu Long (Hồng Kông), lấy ngày 3 tháng 2 làm ngày kỷ niệm thành lập Đảng.',
    ],
  ] as const;

  const file2Lines = [
    [
      'Dòng 2',
      'Hàm: VLOOKUP | Công dụng: Tìm kiếm giá trị theo cột đầu tiên của bảng và trả về giá trị cùng dòng ở cột chỉ định | Cú pháp: =VLOOKUP(lookup_value, table_array, col_index_num, [range_lookup])',
    ],
    [
      'Dòng 3',
      'Hàm: XLOOKUP | Công dụng: Thay thế hiện đại cho VLOOKUP và HLOOKUP, tìm được cả bên trái và bên phải | Cú pháp: =XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found])',
    ],
    [
      'Dòng 4',
      'Hàm: SUMIF | Công dụng: Tính tổng các ô thỏa mãn một điều kiện cụ thể | Cú pháp: =SUMIF(range, criteria, [sum_range])',
    ],
    [
      'Dòng 5',
      'Hàm: COUNTIF | Công dụng: Đếm số lượng ô trong vùng thỏa mãn một điều kiện | Cú pháp: =COUNTIF(range, criteria)',
    ],
    [
      'Dòng 6',
      'Hàm: IF | Công dụng: Kiểm tra điều kiện logic, trả về một giá trị nếu đúng và giá trị khác nếu sai | Cú pháp: =IF(logical_test, value_if_true, value_if_false)',
    ],
    [
      'Dòng 7',
      'Phím tắt: Ctrl + Shift + L | Công dụng: Bật hoặc tắt bộ lọc nhanh (AutoFilter) cho bảng dữ liệu trong Excel',
    ],
    [
      'Dòng 8',
      'Phím tắt: Alt + = | Công dụng: Tự động chèn hàm SUM tính tổng nhanh cho cột hoặc hàng số liền kề trong Excel',
    ],
    [
      'Dòng 9',
      'Phím tắt: Ctrl + F | Công dụng: Mở hộp thoại tìm kiếm văn bản nhanh trong Word, Excel, PowerPoint và trình duyệt web',
    ],
  ] as const;

  const file1: DocFile = {
    id: 'builtin_file_vn',
    collectionId: col1.id,
    name: 'Tom-tat-Kien-thuc-VN.md',
    ext: 'md',
    sourceType: 'builtin',
    chunkCount: file1Lines.length,
    sizeBytes: file1Lines.reduce((sum, [, t]) => sum + t.length, 0),
    hasBlob: false,
    createdAt: NOW,
  };

  const file2: DocFile = {
    id: 'builtin_file_office',
    collectionId: col2.id,
    name: 'So-tay-Excel-va-Phim-tat.csv',
    ext: 'csv',
    sourceType: 'builtin',
    chunkCount: file2Lines.length,
    sizeBytes: file2Lines.reduce((sum, [, t]) => sum + t.length, 0),
    hasBlob: false,
    createdAt: NOW + 1,
  };

  const chunks: Chunk[] = [
    ...file1Lines.map(([loc, text], i) =>
      makeChunk(col1.id, file1.id, file1.name, loc, text, i)
    ),
    ...file2Lines.map(([loc, text], i) =>
      makeChunk(col2.id, file2.id, file2.name, loc, text, i)
    ),
  ];

  return {
    collections: [col1, col2],
    files: [file1, file2],
    chunks,
  };
}
