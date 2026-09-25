import { useLocation } from 'react-router';

/** Route hứng mọi đường dẫn khác, để test kiểm tra đã chuyển trang tới đâu. */
export function LocationProbe() {
  const location = useLocation();
  return <p>Đang ở: {location.pathname + location.search}</p>;
}
