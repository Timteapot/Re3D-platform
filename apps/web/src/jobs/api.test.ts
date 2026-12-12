import { describe, expect, it, vi } from "vitest";

import {
  cancelUpload,
  cancelJob,
  createUpload,
  deleteUploadedImage,
  fetchJobArtifact,
  getJobDetail,
  getStorageQuota,
  listJobs,
  submitUpload,
  uploadImage,
  type UploadSession,
} from "./api";

const upload: UploadSession = {
  upload_id: "2d37c9a2-c086-4c8c-af03-e08ce9fda255",
  status: "uploading",
  image_count: 0,
  total_bytes: 0,
  created_at: "2026-09-24T00:00:00Z",
  updated_at: "2026-09-24T00:00:00Z",
  submitted_at: null,
  cancelled_at: null,
  cancellation_reason: null,
  storage_cleaned_at: null,
  images: [],
  reused: false,
};

describe("job upload API", () => {
  it("creates an idempotent upload session", async () => {
    const request = vi.fn().mockResolvedValue(upload);
    await createUpload(request, "browser-request-001");

    expect(request).toHaveBeenCalledWith("/api/v1/uploads", {
      method: "POST",
      body: JSON.stringify({ idempotency_key: "browser-request-001" }),
    });
  });

  it("loads the authenticated user's storage quota", async () => {
    const request = vi.fn().mockResolvedValue({ used_bytes: 0 });
    await getStorageQuota(request);
    expect(request).toHaveBeenCalledWith("/api/v1/uploads/quota");
  });

  it("posts an explicit real job with the selected task mode and routes", async () => {
    const request = vi.fn().mockResolvedValue({});
    const selection = { execution_mode: "real", task_mode: "selection", branches: ["C", "DA3-Large-1.1"] } as const;
    await submitUpload(request, upload.upload_id, { ...selection, branches: [...selection.branches] });
    expect(request).toHaveBeenCalledWith(`/api/v1/uploads/${upload.upload_id}/submit`, {
      method: "POST",
      body: JSON.stringify(selection),
    });
  });

  it("sends an image as multipart form data", async () => {
    const request = vi.fn().mockResolvedValue(upload);
    const file = new File([new Uint8Array([1, 2, 3])], "camera.png", {
      type: "image/png",
    });
    await uploadImage(request, upload.upload_id, file);

    const [, init] = request.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    const attached = (init.body as FormData).get("file");
    expect(attached).toBeInstanceOf(File);
    expect((attached as File).name).toBe("camera.png");
    expect((attached as File).size).toBe(file.size);
  });

  it("keeps an explicit simulated request available for development clients", async () => {
    const request = vi.fn().mockResolvedValue({ status: "queued" });
    await submitUpload(request, upload.upload_id, {
      execution_mode: "simulated", task_mode: "standard", branches: ["C"],
    });

    expect(request).toHaveBeenCalledWith(
      `/api/v1/uploads/${upload.upload_id}/submit`,
      { method: "POST", body: JSON.stringify({ execution_mode: "simulated", task_mode: "standard", branches: ["C"] }) },
    );
  });

  it("deletes one server-side image and cancels the mutable upload", async () => {
    const request = vi.fn().mockResolvedValue(upload);
    await deleteUploadedImage(request, upload.upload_id, "image-001");
    expect(request).toHaveBeenCalledWith(
      `/api/v1/uploads/${upload.upload_id}/images/image-001`,
      { method: "DELETE" },
    );

    request.mockClear();
    await cancelUpload(request, upload.upload_id);
    expect(request).toHaveBeenCalledWith(
      `/api/v1/uploads/${upload.upload_id}/cancel`,
      { method: "POST" },
    );
  });

  it("loads the summarized job detail and requests job cancellation", async () => {
    const request = vi.fn().mockResolvedValue({ job: { status: "queued" } });
    const jobId = "a43a63ce-b317-4ef4-bfea-8bff2a5f8341";

    await listJobs(request);
    expect(request).toHaveBeenCalledWith("/api/v1/jobs?limit=20");
    request.mockClear();

    await getJobDetail(request, jobId);
    expect(request).toHaveBeenCalledWith(
      `/api/v1/jobs/${jobId}/detail`,
    );

    request.mockClear();
    await cancelJob(request, jobId);
    expect(request).toHaveBeenCalledWith(
      `/api/v1/jobs/${jobId}/cancel`,
      { method: "POST" },
    );
  });

  it("downloads an artifact through the authenticated binary request path", async () => {
    const payload = new Uint8Array([0x67, 0x6c, 0x54, 0x46]);
    const fetchAuthorized = vi.fn().mockResolvedValue(
      new Response(payload, {
        status: 200,
        headers: { "Content-Type": "model/gltf-binary" },
      }),
    );
    const artifact = {
      kind: "glb",
      size_bytes: 4,
      content_type: "model/gltf-binary",
      download_url: "/api/v1/jobs/job-id/artifacts/A-v4/glb",
    };
    const controller = new AbortController();

    const downloaded = await fetchJobArtifact(
      fetchAuthorized,
      artifact,
      controller.signal,
    );

    expect(fetchAuthorized).toHaveBeenCalledWith(artifact.download_url, {
      headers: { Accept: "model/gltf-binary" },
      signal: controller.signal,
    });
    expect(downloaded).toBeInstanceOf(Blob);
    expect(downloaded.size).toBe(4);
    expect(downloaded.type).toBe("model/gltf-binary");
  });
});
