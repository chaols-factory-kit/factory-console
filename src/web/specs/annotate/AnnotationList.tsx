import { Badge, Button, Code, FileButton, Group, Stack, Text, Textarea, Tooltip } from "@mantine/core";
import { MAX_IMAGE_BYTES, MAX_IMAGES, type Annotation } from "../../../shared/annotate.ts";

// 畫面上的標註：Annotation 加一個不會變的 id（編號會重排，id 不會）與該標註下的拒絕原因。
export interface Draft extends Annotation {
  id: number;
  error?: string;
}

const ACCEPT = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error(`讀不了 ${file.name}`));
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.readAsDataURL(file);
  });
}

// 把一批檔案附到一個標註。第六張、超過 5 MB、不是圖片的不加，原因回給呼叫端寫在該標註下。
export async function attachFiles(
  current: Annotation["images"],
  files: File[],
): Promise<{ images: Annotation["images"]; error?: string }> {
  const images = [...current];
  const errors: string[] = [];
  for (const f of files) {
    if (!ACCEPT.includes(f.type)) errors.push(`${f.name}：不是圖片（只收 png、jpeg、gif、webp）`);
    else if (f.size > MAX_IMAGE_BYTES) errors.push(`${f.name}：超過 ${MAX_IMAGE_BYTES / 1024 / 1024} MB`);
    else if (images.length >= MAX_IMAGES) errors.push(`${f.name}：一個標註最多 ${MAX_IMAGES} 張`);
    else {
      try {
        images.push({ name: f.name, mime: f.type, data: await readBase64(f) });
      } catch (e) {
        errors.push(`${f.name}：${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return errors.length ? { images, error: errors.join("；") } : { images };
}

// 長文字截斷，Tooltip 看全文。
function Cut({ text, code }: { text: string; code?: boolean }) {
  return (
    <Tooltip label={text} multiline maw={420} withArrow>
      <Text span truncate="end" fz="xs" display="block" miw={0} data-truncate="">
        {code ? <Code fz="xs">{text}</Code> : text}
      </Text>
    </Tooltip>
  );
}

export function AnnotationList(props: {
  items: Draft[];
  disabled: boolean;
  onNote: (id: number, note: string) => void;
  onFiles: (id: number, files: File[]) => void;
  onRemoveImage: (id: number, index: number) => void;
  onDelete: (id: number) => void;
}) {
  const { items, disabled } = props;
  if (items.length === 0) return <Text fz={13} c="dimmed">還沒有標註。點元素或框一塊區域開始。</Text>;
  return (
    <Stack gap="sm">
      {items.map((a, i) => (
        <Item key={a.id} a={a} n={i + 1} {...props} disabled={disabled} />
      ))}
    </Stack>
  );
}

function Item({
  a,
  n,
  disabled,
  onNote,
  onFiles,
  onRemoveImage,
  onDelete,
}: { a: Draft; n: number } & Omit<Parameters<typeof AnnotationList>[0], "items">) {
  return (
    <Stack gap={4} data-annotation="" data-n={n} style={{ borderTop: "1px solid var(--mantine-color-default-border)" }} pt="xs">
      <Group gap="xs" wrap="nowrap">
        <Badge variant="light" className="tabular-nums">
          {n}
        </Badge>
        <Code fz="xs">{a.plan}</Code>
        <Text fz="xs" c="dimmed">
          {a.kind === "element" ? "元素" : "區域"}
        </Text>
      </Group>
      {a.kind === "element" ? (
        <>
          <Cut text={a.selector ?? ""} code />
          {a.text ? <Cut text={a.text} /> : null}
        </>
      ) : (
        <Text fz="xs" className="tabular-nums">
          區域 {Math.round(a.rect.x)},{Math.round(a.rect.y)} {Math.round(a.rect.w)}×{Math.round(a.rect.h)}
        </Text>
      )}
      <Textarea
        aria-label={`標註 ${n} 的意見`}
        placeholder="意見。可以直接貼上圖片"
        rows={3}
        value={a.note}
        disabled={disabled}
        onChange={(e) => onNote(a.id, e.currentTarget.value)}
        onPaste={(e) => {
          const files = [...(e.clipboardData?.files ?? [])];
          if (files.length === 0) return;
          e.preventDefault();
          onFiles(a.id, files);
        }}
      />
      <Group gap="xs">
        <FileButton accept="image/*" multiple disabled={disabled} onChange={(files) => files.length && onFiles(a.id, files)}>
          {(p) => (
            <Button {...p} type="button" variant="default" size="xs" disabled={disabled}>
              附圖
            </Button>
          )}
        </FileButton>
        <Button type="button" variant="default" size="xs" color="red" disabled={disabled} onClick={() => onDelete(a.id)}>
          刪除
        </Button>
      </Group>
      {a.images.map((img, k) => (
        <Group key={`${img.name}-${k}`} gap="xs" wrap="nowrap" data-image="">
          <Text fz="xs" truncate="end" miw={0}>
            {img.name}
          </Text>
          <Button type="button" variant="subtle" size="compact-xs" disabled={disabled} onClick={() => onRemoveImage(a.id, k)}>
            {`移除 ${img.name}`}
          </Button>
        </Group>
      ))}
      {a.error ? (
        <Text role="alert" fz="xs" c="red.7">
          {a.error}
        </Text>
      ) : null}
    </Stack>
  );
}
