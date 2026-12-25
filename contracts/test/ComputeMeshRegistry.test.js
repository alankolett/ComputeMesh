const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("ComputeMeshRegistry", function () {
  async function deployFixture() {
    const [owner, recorder, stranger] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("ComputeMeshRegistry");
    const registry = await Factory.deploy();
    await registry.waitForDeployment();
    return { registry, owner, recorder, stranger };
  }

  it("records a valid job completion and emits JobCompleted", async function () {
    const { registry, owner } = await deployFixture();
    const jobId = "job-11111111-2222-3333-4444-555555555555";
    const outputHash = ethers.keccak256(ethers.toUtf8Bytes("canonical-output-v1"));

    await expect(registry.recordJobCompletion(jobId, outputHash, 100, 10, 1000))
      .to.emit(registry, "JobCompleted");

    expect(await registry.isJobRecorded(jobId)).to.equal(true);
    expect(await registry.totalJobsRecorded()).to.equal(1n);
    expect(await registry.totalSimulatedCredits()).to.equal(1000n);

    const record = await registry.getJobRecord(jobId);
    expect(record.jobId).to.equal(jobId);
    expect(record.outputHash).to.equal(outputHash);
    expect(record.taskCount).to.equal(100n);
    expect(record.verifiedCount).to.equal(10n);
    expect(record.simulatedCredits).to.equal(1000n);
    expect(record.recordedBy).to.equal(owner.address);
    expect(record.exists).to.equal(true);
  });

  it("rejects duplicate job completion records to prevent double rewards", async function () {
    const { registry } = await deployFixture();
    const jobId = "dup-job-id";
    const hashA = ethers.keccak256(ethers.toUtf8Bytes("a"));
    const hashB = ethers.keccak256(ethers.toUtf8Bytes("b"));

    await registry.recordJobCompletion(jobId, hashA, 10, 2, 100);
    await expect(registry.recordJobCompletion(jobId, hashB, 10, 2, 100))
      .to.be.revertedWithCustomError(registry, "DuplicateJobRecord")
      .withArgs(jobId);

    expect(await registry.totalSimulatedCredits()).to.equal(100n);
    expect(await registry.totalJobsRecorded()).to.equal(1n);
  });

  it("enforces authorized recorder access control", async function () {
    const { registry, recorder, stranger } = await deployFixture();
    const hash = ethers.keccak256(ethers.toUtf8Bytes("out"));

    await expect(registry.connect(stranger).recordJobCompletion("job-x", hash, 1, 1, 10))
      .to.be.revertedWithCustomError(registry, "Unauthorized");

    await registry.setRecorder(recorder.address, true);
    await registry.connect(recorder).recordJobCompletion("job-x", hash, 1, 1, 10);
    expect(await registry.isJobRecorded("job-x")).to.equal(true);
  });

  it("rejects invalid inputs", async function () {
    const { registry } = await deployFixture();
    const hash = ethers.keccak256(ethers.toUtf8Bytes("ok"));

    await expect(registry.recordJobCompletion("", hash, 1, 0, 10))
      .to.be.revertedWithCustomError(registry, "InvalidJobId");
    await expect(registry.recordJobCompletion("j1", ethers.ZeroHash, 1, 0, 10))
      .to.be.revertedWithCustomError(registry, "InvalidOutputHash");
    await expect(registry.recordJobCompletion("j2", hash, 0, 0, 10))
      .to.be.revertedWithCustomError(registry, "InvalidTaskCount");
  });
});
