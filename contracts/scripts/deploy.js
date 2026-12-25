const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying ComputeMeshRegistry with account:", deployer.address);

  const Registry = await hre.ethers.getContractFactory("ComputeMeshRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();

  const contractAddress = await registry.getAddress();
  const network = await hre.ethers.provider.getNetwork();
  const artifact = await hre.artifacts.readArtifact("ComputeMeshRegistry");

  const deploymentInfo = {
    contractName: "ComputeMeshRegistry",
    address: contractAddress,
    chainId: Number(network.chainId),
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const outDir = process.env.DEPLOYMENT_OUT_DIR || path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "deployment.json");
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));

  console.log(`ComputeMeshRegistry deployed to ${contractAddress}`);
  console.log(`Deployment artifact written to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
