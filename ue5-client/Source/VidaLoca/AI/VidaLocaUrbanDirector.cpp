#include "VidaLocaUrbanDirector.h"
#include "AI/VidaLocaNpcCharacter.h"
#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "UI/VidaLocaHUD.h"

AVidaLocaUrbanDirector::AVidaLocaUrbanDirector()
{
	PrimaryActorTick.bCanEverTick = false;
	CivilianNpcClass = AVidaLocaNpcCharacter::StaticClass();
	PoliceNpcClass = AVidaLocaNpcCharacter::StaticClass();
	SwatNpcClass = AVidaLocaNpcCharacter::StaticClass();
	PoliceCruiserClass = AVidaLocaVehiclePawn::StaticClass();
}

void AVidaLocaUrbanDirector::BeginPlay()
{
	Super::BeginPlay();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnProfileUpdated.AddDynamic(this, &AVidaLocaUrbanDirector::HandleProfileUpdated);
		}
		if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
		{
			Rt->OnCombatShot.AddDynamic(this, &AVidaLocaUrbanDirector::HandleCombatShot);
		}
	}

	PopulateInitialCivilians();
}

void AVidaLocaUrbanDirector::PopulateInitialCivilians()
{
	UWorld* World = GetWorld();
	if (!World || !CivilianNpcClass)
	{
		return;
	}

	const int32 TargetCount = FMath::Clamp(MaxCivilians, 0, 12);
	while (CivilianPool.Num() < TargetCount)
	{
		const FVector SpawnLoc = ComputePerimeterSpawnLocation(900.0f, 3800.0f);
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
		AVidaLocaNpcCharacter* Npc = World->SpawnActor<AVidaLocaNpcCharacter>(
			CivilianNpcClass,
			SpawnLoc,
			FRotator(0.0f, FMath::FRandRange(0.0f, 360.0f), 0.0f),
			Params);
		if (!Npc)
		{
			break;
		}
		Npc->ConfigureRole(EVidaLocaNpcRole::Civilian);
		CivilianPool.Add(Npc);
	}
}

void AVidaLocaUrbanDirector::HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile)
{
	ReconcileWantedLevel(Profile.WantedLevel);
}

void AVidaLocaUrbanDirector::HandleCombatShot(const FVidaLocaCombatShot& Shot)
{
	NotifyGunshot(Shot.Origin, ResolveLocalPlayerPawn());
}

void AVidaLocaUrbanDirector::NotifyGunshot(const FVector& ShotOriginCm, AActor* InstigatorActor)
{
	AActor* Shooter = IsValid(InstigatorActor) ? InstigatorActor : ResolveLocalPlayerPawn();
	for (const TObjectPtr<AVidaLocaNpcCharacter>& Civ : CivilianPool)
	{
		if (IsValid(Civ))
		{
			Civ->AlertGunshot(ShotOriginCm, Shooter);
		}
	}
	for (const TObjectPtr<AVidaLocaNpcCharacter>& Cop : PolicePool)
	{
		if (IsValid(Cop))
		{
			Cop->AlertGunshot(ShotOriginCm, Shooter);
		}
	}
}

void AVidaLocaUrbanDirector::ReconcileWantedLevel(int32 NewWantedLevel)
{
	const int32 Clamped = FMath::Clamp(NewWantedLevel, 0, 5);
	const int32 PrevWanted = ActiveWantedLevel;
	ActiveWantedLevel = Clamped;

	UWorld* World = GetWorld();
	if (!World)
	{
		return;
	}

	APawn* PlayerPawn = ResolveLocalPlayerPawn();

	const int32 TargetPolice = Clamped * 2;
	while (PolicePool.Num() > TargetPolice)
	{
		AVidaLocaNpcCharacter* Removed = PolicePool.Pop();
		if (IsValid(Removed))
		{
			Removed->Destroy();
		}
	}

	while (PolicePool.Num() < TargetPolice)
	{
		const bool bUseSwat = (Clamped >= 4 && (PolicePool.Num() % 2 == 1));
		TSubclassOf<AVidaLocaNpcCharacter> SpawnClass = bUseSwat ? SwatNpcClass : PoliceNpcClass;
		if (!SpawnClass)
		{
			break;
		}
		const FVector SpawnLoc = ComputePerimeterSpawnLocation(2500.0f, 4500.0f);
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
		AVidaLocaNpcCharacter* Cop = World->SpawnActor<AVidaLocaNpcCharacter>(SpawnClass, SpawnLoc, FRotator::ZeroRotator, Params);
		if (!Cop)
		{
			break;
		}
		Cop->ConfigureRole(bUseSwat ? EVidaLocaNpcRole::SwatUnit : EVidaLocaNpcRole::PoliceOfficer);
		if (PlayerPawn)
		{
			Cop->SetPursuitTarget(PlayerPawn);
		}
		PolicePool.Add(Cop);
	}

	const int32 TargetCruisers = (Clamped >= 3) ? (Clamped - 2) : 0;
	for (int32 i = CruiserPool.Num() - 1; i >= 0 && CruiserPool.Num() > TargetCruisers; --i)
	{
		AVidaLocaVehiclePawn* Candidate = CruiserPool[i].Get();
		if (!IsValid(Candidate))
		{
			CruiserPool.RemoveAt(i);
		}
		else if (!Candidate->HasDriver())
		{
			Candidate->Destroy();
			CruiserPool.RemoveAt(i);
		}
	}

	while (CruiserPool.Num() < TargetCruisers && PoliceCruiserClass)
	{
		const FVector SpawnLoc = ComputePerimeterSpawnLocation(2800.0f, 4800.0f);
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
		AVidaLocaVehiclePawn* Cruiser = World->SpawnActor<AVidaLocaVehiclePawn>(PoliceCruiserClass, SpawnLoc, FRotator::ZeroRotator, Params);
		if (!Cruiser)
		{
			break;
		}
		Cruiser->VehicleClass = TEXT("POLICE");
		Cruiser->bIsPoliceCruiser = true;
		Cruiser->bSirenActive = true;
		CruiserPool.Add(Cruiser);
	}

	if (Clamped > PrevWanted)
	{
		if (APlayerController* PC = World->GetFirstPlayerController())
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
			{
				HUD->PushNarrativeFeed(
					FString::Printf(TEXT("NIVEL DE BUSQUEDA %d/5 — %d unidades desplegadas en Gran Via"), Clamped, TargetPolice),
					true);
			}
		}
	}
}

FVector AVidaLocaUrbanDirector::ComputePerimeterSpawnLocation(float MinRadiusCm, float MaxRadiusCm) const
{
	FVector Origin = FVector::ZeroVector;
	if (APawn* PlayerPawn = ResolveLocalPlayerPawn())
	{
		Origin = PlayerPawn->GetActorLocation();
	}
	const float Angle = FMath::FRandRange(0.0f, 2.0f * PI);
	const float Radius = FMath::FRandRange(MinRadiusCm, MaxRadiusCm);
	return Origin + FVector(FMath::Cos(Angle) * Radius, FMath::Sin(Angle) * Radius, 60.0f);
}

APawn* AVidaLocaUrbanDirector::ResolveLocalPlayerPawn() const
{
	if (UWorld* World = GetWorld())
	{
		if (APlayerController* PC = World->GetFirstPlayerController())
		{
			return PC->GetPawn();
		}
	}
	return nullptr;
}
