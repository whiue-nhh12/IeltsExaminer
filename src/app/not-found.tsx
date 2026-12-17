import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <div className="bento-card rounded-3xl p-8">
        <p className="font-mono text-sm font-black text-coral-500">ERROR 404</p>
        <h1 className="mt-2 text-3xl font-black text-obsidian">Không tìm thấy trang</h1>
        <p className="mt-2 text-sm font-medium text-neutral-500">
          Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi.
        </p>
        <Link href="/" className="btn-primary mt-6 inline-block rounded-xl px-6 py-3 text-sm font-black">
          Quay về Studio
        </Link>
      </div>
    </main>
  );
}
