#include "VidaLocaExplorationSubsystem.h"

TArray<uint8>& UVidaLocaExplorationSubsystem::GetOrInitGrid(const FString& MapName)
{
	if (TArray<uint8>* Existing = FogGrids.Find(MapName))
	{
		return *Existing;
	}
	TArray<uint8>& NewGrid = FogGrids.Add(MapName);
	NewGrid.Init(0, GridSize * GridSize);
	return NewGrid;
}

int32 UVidaLocaExplorationSubsystem::RevealAroundLocation(const FString& MapName, const FVector& WorldLoc, float RadiusCm)
{
	const FString Key = MapName.IsEmpty() ? TEXT("default") : MapName;
	TArray<uint8>& Grid = GetOrInitGrid(Key);

	const float Span = WorldMaxCm - WorldMinCm;
	const float CellSize = Span / static_cast<float>(GridSize);
	const int32 CenterX = FMath::Clamp(FMath::FloorToInt((WorldLoc.X - WorldMinCm) / CellSize), 0, GridSize - 1);
	const int32 CenterY = FMath::Clamp(FMath::FloorToInt((WorldLoc.Y - WorldMinCm) / CellSize), 0, GridSize - 1);
	const int32 CellRadius = FMath::Max(1, FMath::CeilToInt(RadiusCm / CellSize));

	int32 NewlyRevealed = 0;
	for (int32 DY = -CellRadius; DY <= CellRadius; ++DY)
	{
		for (int32 DX = -CellRadius; DX <= CellRadius; ++DX)
		{
			const int32 GX = CenterX + DX;
			const int32 GY = CenterY + DY;
			if (GX < 0 || GX >= GridSize || GY < 0 || GY >= GridSize)
			{
				continue;
			}
			if (DX * DX + DY * DY > CellRadius * CellRadius + 1)
			{
				continue;
			}
			const int32 Idx = GY * GridSize + GX;
			if (Grid[Idx] == 0)
			{
				Grid[Idx] = 1;
				++NewlyRevealed;
			}
		}
	}

	if (NewlyRevealed > 0)
	{
		const float Pct = GetExploredPercent(Key);
		const int32 PrevMilestone = LastMilestoneByMap.FindRef(Key);
		static const int32 Milestones[] = { 10, 25, 50, 75, 100 };
		for (int32 M : Milestones)
		{
			if (Pct >= static_cast<float>(M) && PrevMilestone < M)
			{
				LastMilestoneByMap.Add(Key, M);
				break;
			}
		}
	}

	return NewlyRevealed;
}

float UVidaLocaExplorationSubsystem::GetExploredPercent(const FString& MapName) const
{
	const FString Key = MapName.IsEmpty() ? TEXT("default") : MapName;
	const TArray<uint8>* Grid = FogGrids.Find(Key);
	if (!Grid || Grid->Num() == 0)
	{
		return 0.0f;
	}
	int32 Count = 0;
	for (uint8 Cell : *Grid)
	{
		if (Cell != 0)
		{
			++Count;
		}
	}
	return (static_cast<float>(Count) / static_cast<float>(Grid->Num())) * 100.0f;
}

bool UVidaLocaExplorationSubsystem::IsCellExplored(const FString& MapName, int32 GX, int32 GY) const
{
	if (GX < 0 || GX >= GridSize || GY < 0 || GY >= GridSize)
	{
		return false;
	}
	const FString Key = MapName.IsEmpty() ? TEXT("default") : MapName;
	const TArray<uint8>* Grid = FogGrids.Find(Key);
	if (!Grid)
	{
		return false;
	}
	const int32 Idx = GY * GridSize + GX;
	return Grid->IsValidIndex(Idx) && (*Grid)[Idx] != 0;
}

bool UVidaLocaExplorationSubsystem::RegisterSecretDiscovery(const FString& SecretId, const FString& Title, const FString& RewardSummary)
{
	if (SecretId.IsEmpty() || DiscoveredSecretIds.Contains(SecretId))
	{
		return false;
	}
	DiscoveredSecretIds.Add(SecretId);
	OnSecretDiscovered.Broadcast(SecretId, Title, RewardSummary);
	return true;
}
