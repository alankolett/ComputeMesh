// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ComputeMeshRegistry
 * @notice Immutable on-chain completion ledger for ComputeMesh jobs.
 *         Stores ONLY compact audit metadata (jobId, canonical output hash,
 *         task count, completion timestamp, and simulated credit allocation).
 *         Off-chain execution artifacts remain in PostgreSQL/object storage.
 * @dev    Credits tracked here are strictly SIMULATED integer units for
 *         prototype accounting — NOT a cryptocurrency or payment token.
 */
contract ComputeMeshRegistry {
    struct JobRecord {
        string jobId;
        bytes32 outputHash;
        uint256 taskCount;
        uint256 verifiedCount;
        uint256 simulatedCredits;
        uint256 completedAt;
        address recordedBy;
        bool exists;
    }

    address public immutable owner;
    uint256 public totalJobsRecorded;
    uint256 public totalSimulatedCredits;

    mapping(string => JobRecord) private records;
    mapping(address => bool) public authorizedRecorders;
    string[] private jobIds;

    event RecorderUpdated(address indexed recorder, bool authorized);
    event JobCompleted(
        string indexed jobIdHash,
        string jobId,
        bytes32 outputHash,
        uint256 taskCount,
        uint256 verifiedCount,
        uint256 simulatedCredits,
        uint256 completedAt,
        address indexed recordedBy
    );

    error Unauthorized();
    error InvalidJobId();
    error InvalidOutputHash();
    error InvalidTaskCount();
    error DuplicateJobRecord(string jobId);
    error JobNotFound(string jobId);

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyRecorder() {
        if (msg.sender != owner && !authorizedRecorders[msg.sender]) {
            revert Unauthorized();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedRecorders[msg.sender] = true;
        emit RecorderUpdated(msg.sender, true);
    }

    function setRecorder(address recorder, bool authorized) external onlyOwner {
        authorizedRecorders[recorder] = authorized;
        emit RecorderUpdated(recorder, authorized);
    }

    /**
     * @notice Record a verified job completion on-chain. Reverts on duplicate jobId
     *         to prevent replayed or duplicate simulated credit allocations.
     */
    function recordJobCompletion(
        string calldata jobId,
        bytes32 outputHash,
        uint256 taskCount,
        uint256 verifiedCount,
        uint256 simulatedCredits
    ) external onlyRecorder {
        if (bytes(jobId).length == 0 || bytes(jobId).length > 64) {
            revert InvalidJobId();
        }
        if (outputHash == bytes32(0)) {
            revert InvalidOutputHash();
        }
        if (taskCount == 0) {
            revert InvalidTaskCount();
        }
        if (records[jobId].exists) {
            revert DuplicateJobRecord(jobId);
        }

        uint256 ts = block.timestamp;
        records[jobId] = JobRecord({
            jobId: jobId,
            outputHash: outputHash,
            taskCount: taskCount,
            verifiedCount: verifiedCount,
            simulatedCredits: simulatedCredits,
            completedAt: ts,
            recordedBy: msg.sender,
            exists: true
        });

        jobIds.push(jobId);
        totalJobsRecorded += 1;
        totalSimulatedCredits += simulatedCredits;

        emit JobCompleted(
            jobId,
            jobId,
            outputHash,
            taskCount,
            verifiedCount,
            simulatedCredits,
            ts,
            msg.sender
        );
    }

    function isJobRecorded(string calldata jobId) external view returns (bool) {
        return records[jobId].exists;
    }

    function getJobRecord(string calldata jobId) external view returns (JobRecord memory) {
        if (!records[jobId].exists) {
            revert JobNotFound(jobId);
        }
        return records[jobId];
    }

    function getJobCount() external view returns (uint256) {
        return jobIds.length;
    }

    function getJobIdAt(uint256 index) external view returns (string memory) {
        return jobIds[index];
    }
}
