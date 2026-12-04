import type { ChartInterval } from '../community/chart-state';

/**
 * Community samples for production (reviews/community-samples.decision.md §2). Every person and text is invented: no real people,
 * no real handles. The snapshots and chart states are real Binance data captured by `scripts/capture-community-samples.mjs`
 * (files in `backend/prisma/community-samples/`); each text describes its own snapshot. Times are hours before the load.
 */
export const SAMPLE_EMAIL_DOMAIN = 'samples.crypto-alert.invalid';
export const SAMPLE_BIO_SUFFIX = ' · Tài khoản minh hoạ của đồ án';
export const IDEA_DISCLAIMER = 'Không phải lời khuyên đầu tư.';
/** Everything is spread over the 5 days before the load. */
export const SPREAD_HOURS = 120;

export type Who = 'ha' | 'ngoc' | 'ducanh' | 'linh' | 'nam';
export const SAMPLE_USERS: { key: Who; displayName: string; bio: string }[] = [
  { key: 'ha', displayName: 'Thu Hà Đặng', bio: 'Theo dõi BTC và ETH trên khung 4 giờ, thích các mô hình giá rõ ràng.' },
  { key: 'ngoc', displayName: 'Bảo Ngọc Vũ', bio: 'Quan tâm khối lượng giao dịch và các vùng hỗ trợ, kháng cự.' },
  { key: 'ducanh', displayName: 'Đức Anh Trịnh', bio: 'Ghi chép phân tích kỹ thuật để tự học, chủ yếu khung ngày.' },
  { key: 'linh', displayName: 'Khánh Linh Đỗ', bio: 'Hay so sánh altcoin với BTC, dùng RSI và MACD.' },
  { key: 'nam', displayName: 'Hoàng Nam Lý', bio: 'Giao dịch ngắn hạn, luôn ghi rõ khi nào nhận định sai.' },
];

export type SampleComment = { by: Who; body: string; replies?: { by: Who; body: string }[] };
export type SampleIdea = {
  /** Snapshot `<file>.webp` and its chart state in `charts.json`. */
  file: string;
  by: Who;
  symbol: string;
  interval: ChartInterval;
  direction: 'LONG' | 'SHORT' | 'NEUTRAL';
  hoursAgo: number;
  title: string;
  body: string;
  likes: Who[];
  comments?: SampleComment[];
};

export const SAMPLE_IDEAS: SampleIdea[] = [
  {
    file: '1-btcusdt-4h', by: 'ha', symbol: 'BTCUSDT', interval: '4h', direction: 'SHORT', hoursAgo: 20, likes: ['ngoc', 'nam', 'ducanh'],
    title: 'BTC thủng vùng đi ngang 58–61 nghìn trên khung 4 giờ',
    body: 'Từ cuối tháng 11, BTC đi ngang khá lâu trong vùng khoảng 58.000 đến 61.000 trên khung 4 giờ, các đường MA 7 và MA 25 quấn vào nhau.\n\nĐầu tháng 12 giá giảm mạnh và đóng nến dưới đáy của vùng này, kèm khối lượng lớn nhất trong cả khoảng nhìn. Hiện giá nằm dưới cả ba đường MA 7, MA 25 và MA 99, MA 25 cũng đã quay đầu đi xuống.\n\nVới tôi, vùng 58.000 đến 61.000 bây giờ là kháng cự. Nhận định này sai nếu giá quay lại đóng nến 4 giờ trên vùng đó và giữ được.\n\nKhông phải lời khuyên đầu tư.',
    comments: [
      { by: 'nam', body: 'Khối lượng ở cây nến giảm mạnh đó lớn thật, gần gấp ba trung bình.', replies: [{ by: 'ha', body: 'Đúng vậy, nên mình chưa coi nhịp hồi nhỏ sau đó là tín hiệu đảo chiều.' }] },
      { by: 'ngoc', body: 'Mình cũng đánh dấu vùng 58 nghìn là kháng cự gần nhất.' },
      { by: 'linh', body: 'Các altcoin lớn giảm cùng lúc, có vẻ đây là nhịp giảm chung của cả thị trường.' },
    ],
  },
  {
    file: '2-ethusdt-1d', by: 'ducanh', symbol: 'ETHUSDT', interval: '1d', direction: 'NEUTRAL', hoursAgo: 44, likes: ['ha', 'linh'],
    title: 'ETH khung ngày: giảm kéo dài từ tháng 10, RSI sát vùng 30',
    body: 'Trên khung ngày, ETH tạo đỉnh quanh 2.800 vào tháng 10 rồi giảm dần, mỗi nhịp hồi đều thấp hơn nhịp trước. MA 7 và MA 25 đã cắt xuống dưới MA 99.\n\nRSI hiện ở sát mức 30, tức là đà giảm đã kéo dài. RSI thấp chưa phải là tín hiệu đảo chiều, nó chỉ cho biết bên bán đang chiếm ưu thế khá lâu.\n\nTôi đứng ngoài và chờ một trong hai điều: giá lấy lại MA 25 trên khung ngày, hoặc RSI tạo phân kỳ dương rõ ràng.\n\nKhông phải lời khuyên đầu tư.',
    comments: [{ by: 'linh', body: 'Bạn xem RSI 14 phiên mặc định hay chỉnh tham số khác?', replies: [{ by: 'ducanh', body: 'Mình để mặc định 14 phiên.' }] }],
  },
  {
    file: '3-solusdt-1h', by: 'nam', symbol: 'SOLUSDT', interval: '1h', direction: 'SHORT', hoursAgo: 9, likes: ['ha', 'ngoc', 'linh', 'ducanh'],
    title: 'SOL hồi lên gần 70 rồi giảm lại, đỉnh thấp dần trên khung 1 giờ',
    body: 'Sau nhịp giảm mạnh ngày 3/12, SOL hồi lên gần vùng 70 trên khung 1 giờ nhưng không giữ được. Từ đó các đỉnh thấp dần và giá quay về quanh 63.\n\nMACD nằm dưới mức 0 và đường MACD vẫn dưới đường tín hiệu. Khối lượng ở các nến giảm cao hơn ở các nến tăng.\n\nNhận định này sai nếu giá vượt lại đỉnh gần nhất quanh 69 đến 70 với khối lượng tốt.\n\nKhông phải lời khuyên đầu tư.',
    comments: [
      { by: 'ha', body: 'Biểu đồ rõ ràng, cảm ơn bạn đã ghi điều kiện sai của nhận định.' },
      { by: 'ducanh', body: 'Khung 1 giờ nhiễu nhiều, bạn có xem thêm khung 4 giờ không?', replies: [{ by: 'nam', body: 'Có, khung 4 giờ cũng đang dưới MA 25 nên mình giữ góc nhìn này.' }] },
    ],
  },
  {
    file: '4-bnbusdt-4h', by: 'ngoc', symbol: 'BNBUSDT', interval: '4h', direction: 'NEUTRAL', hoursAgo: 30, likes: ['linh'],
    title: 'BNB rời vùng quanh 550 trên khung 4 giờ, theo dõi phản ứng gần 490',
    body: '',
    comments: [{ by: 'nam', body: 'Mình cũng đang chờ xem vùng 490 có giữ được không.' }],
  },
  {
    file: '5-xrpusdt-1d', by: 'linh', symbol: 'XRPUSDT', interval: '1d', direction: 'NEUTRAL', hoursAgo: 68, likes: ['ducanh', 'ngoc'],
    title: 'XRP về dưới 0,80 trên khung ngày, RSI chạm vùng quá bán',
    body: 'XRP giảm từ vùng 1,60 hồi tháng 10 xuống dưới 0,80, giá nằm dưới cả ba đường MA trên khung ngày.\n\nRSI vừa chạm mức 30. Những lần RSI xuống thấp như vậy thường đi kèm biến động mạnh theo cả hai hướng, nên tôi chưa chọn phe.\n\nĐiều tôi theo dõi: giá có đóng nến ngày trở lại trên vùng 0,90 hay không, và khối lượng ở các nến giảm có nhỏ dần không.\n\nKhông phải lời khuyên đầu tư.',
    comments: [{ by: 'ha', body: 'So với BTC thì XRP giảm mạnh hơn khá nhiều trong cùng khoảng thời gian.' }],
  },
  {
    file: '6-dogeusdt-4h', by: 'nam', symbol: 'DOGEUSDT', interval: '4h', direction: 'SHORT', hoursAgo: 55, likes: [],
    title: 'DOGE quay về nửa dưới biên độ 0,052–0,060 trên khung 4 giờ',
    body: 'Hai tuần gần đây DOGE dao động trong biên độ khoảng 0,052 đến 0,060 trên khung 4 giờ. Lần chạm cạnh trên đầu tháng 12 bị bán xuống ngay.\n\nGiá hiện ở nửa dưới biên độ và dưới MA 25, MA 99 vẫn dốc xuống phía trên. Tôi nghiêng về khả năng giá kiểm tra lại cạnh dưới.\n\nNhận định này sai nếu giá đóng nến 4 giờ trên MA 99.\n\nKhông phải lời khuyên đầu tư.',
  },
  {
    file: '7-btcusdt-1d', by: 'ducanh', symbol: 'BTCUSDT', interval: '1d', direction: 'NEUTRAL', hoursAgo: 96, likes: ['ha', 'nam'],
    title: 'Ghi lại BTC khung ngày để so sánh sau vài tuần',
    body: '',
    comments: [{ by: 'ngoc', body: 'Ý hay, mình cũng hay lưu biểu đồ để xem lại sau.' }],
  },
  {
    file: '8-ethusdt-4h', by: 'ngoc', symbol: 'ETHUSDT', interval: '4h', direction: 'LONG', hoursAgo: 4, likes: ['ducanh'],
    title: 'ETH khung 4 giờ: RSI bật lên từ 30, chờ hồi kỹ thuật ngắn hạn',
    body: 'Sau cây nến giảm mạnh xuống gần 1.500, ETH đứng lại được và RSI trên khung 4 giờ bật lên từ mức 30.\n\nĐây chỉ là góc nhìn hồi kỹ thuật ngắn hạn trong một xu hướng giảm: giá vẫn dưới MA 25 và MA 99. Vùng đầu tiên tôi theo dõi là MA 25 quanh 1.650.\n\nNhận định này sai ngay khi giá đóng nến 4 giờ dưới đáy gần nhất quanh 1.500.\n\nKhông phải lời khuyên đầu tư.',
    comments: [
      { by: 'ducanh', body: 'Mình thấy khối lượng ở nhịp bật lên chưa lớn lắm.', replies: [{ by: 'ngoc', body: 'Đúng, vì vậy mình chỉ coi đây là hồi ngắn hạn.' }] },
      { by: 'nam', body: 'Ngược hướng với mình nhưng điều kiện sai ghi rõ, rất dễ theo dõi.' },
    ],
  },
]; // prettier-ignore

export const SAMPLE_MINDS: { by: Who; symbol: string; hoursAgo: number; body: string; likes: Who[]; comments?: SampleComment[] }[] = [
  { by: 'ha', symbol: 'BTCUSDT', hoursAgo: 2, likes: ['ngoc', 'nam'], body: 'Hôm nay BTC đi khá chậm sau nhịp giảm mạnh. Mình đang chờ xem vùng 50 nghìn phản ứng thế nào.' },
  { by: 'nam', symbol: 'SOLUSDT', hoursAgo: 6, likes: ['linh'], body: 'SOL biến động mạnh hơn BTC nhiều trong mấy ngày nay, khung 1 giờ rất nhiễu.' },
  { by: 'linh', symbol: 'ETHUSDT', hoursAgo: 11, likes: ['ha', 'ducanh', 'ngoc'], body: 'ETH/BTC vẫn chưa có dấu hiệu khỏe lên. Mình tiếp tục quan sát.', comments: [{ by: 'ducanh', body: 'Mình cũng thấy vậy, tỷ giá này giảm từ tháng 10.' }] },
  { by: 'ducanh', symbol: 'BTCUSDT', hoursAgo: 15, likes: ['ha'], body: 'Ghi chú cho bản thân: RSI thấp không có nghĩa là giá sắp tăng ngay.' },
  { by: 'ngoc', symbol: 'BNBUSDT', hoursAgo: 22, likes: [], body: 'BNB giảm cùng nhịp với cả thị trường, khối lượng tăng rõ ở cây nến ngày 3/12.' },
  { by: 'ha', symbol: 'ETHUSDT', hoursAgo: 27, likes: ['linh', 'nam'], body: 'Mọi người thường dùng khung nào để xác nhận xu hướng? Mình hay xem khung 4 giờ và khung ngày cùng lúc.', comments: [{ by: 'nam', body: 'Mình xem khung 1 giờ cho chi tiết, khung 4 giờ để xem xu hướng.', replies: [{ by: 'ha', body: 'Cách đó hợp lý, mình sẽ thử kết hợp như vậy.' }] }, { by: 'linh', body: 'Mình chủ yếu khung ngày, đỡ bị nhiễu hơn.' }] },
  { by: 'nam', symbol: 'DOGEUSDT', hoursAgo: 33, likes: [], body: 'DOGE đi ngang trong biên độ hẹp, chưa có gì đáng chú ý.' },
  { by: 'linh', symbol: 'XRPUSDT', hoursAgo: 40, likes: ['ngoc'], body: 'XRP giảm mạnh hơn mặt bằng chung. Mình theo dõi thêm khối lượng vài phiên tới.' },
  { by: 'ducanh', symbol: 'SOLUSDT', hoursAgo: 49, likes: ['nam', 'ha'], body: 'Vừa đọc lại cách tính MACD. Đường tín hiệu là trung bình 9 phiên của đường MACD, hiểu ra thì đọc biểu đồ dễ hơn hẳn.' },
  { by: 'ngoc', symbol: 'BTCUSDT', hoursAgo: 58, likes: ['ducanh'], body: 'Khối lượng giao dịch BTC tăng rõ trong nhịp giảm vừa rồi, nhiều hơn hẳn các nhịp hồi trước đó.', comments: [{ by: 'ha', body: 'Khối lượng ở chiều giảm lớn hơn chiều tăng là điều mình cũng để ý.' }] },
  { by: 'ha', symbol: 'SOLUSDT', hoursAgo: 72, likes: [], body: 'Thử dùng biểu đồ vùng cho SOL khung ngày, nhìn xu hướng tổng thể dễ hơn nến.' },
  { by: 'linh', symbol: 'BNBUSDT', hoursAgo: 84, likes: ['nam'], body: 'BNB thường biến động ít hơn các altcoin khác, nhưng tuần này thì không.' },
  { by: 'nam', symbol: 'ETHUSDT', hoursAgo: 101, likes: ['ha', 'ngoc'], body: 'Ghi chú: luôn viết ra điều kiện khiến nhận định của mình sai trước khi đăng.' },
  { by: 'ducanh', symbol: 'XRPUSDT', hoursAgo: 115, likes: [], body: 'Đang tập đọc biểu đồ XRP khung ngày, thấy MA 99 khá hữu ích để nhìn xu hướng dài.' },
]; // prettier-ignore

/** Follows between the sample people only. */
export const SAMPLE_FOLLOWS: [Who, Who][] = [['ngoc', 'ha'], ['nam', 'ha'], ['ducanh', 'ha'], ['ha', 'nam'], ['linh', 'ducanh'], ['ngoc', 'linh'], ['ducanh', 'nam']]; // prettier-ignore

/** Community votes for the UTC day of the load. */
export const SAMPLE_VOTES: [Who, 'BTCUSDT' | 'ETHUSDT' | 'SOLUSDT', 'BULL' | 'BEAR'][] = [
  ['ha', 'BTCUSDT', 'BEAR'], ['ngoc', 'BTCUSDT', 'BEAR'], ['ducanh', 'BTCUSDT', 'BULL'], ['nam', 'BTCUSDT', 'BEAR'], ['linh', 'BTCUSDT', 'BULL'],
  ['ha', 'ETHUSDT', 'BEAR'], ['ngoc', 'ETHUSDT', 'BULL'], ['linh', 'ETHUSDT', 'BEAR'],
  ['nam', 'SOLUSDT', 'BEAR'], ['ducanh', 'SOLUSDT', 'BEAR'], ['ha', 'SOLUSDT', 'BULL'],
]; // prettier-ignore
