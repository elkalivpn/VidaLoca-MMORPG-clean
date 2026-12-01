#include "VidaLocaGameMode.h"
#include "VidaLocaCharacter.h"
#include "Network/VidaLocaRealtimeSubsystem.h"

AVidaLocaGameMode::AVidaLocaGameMode()
{
	DefaultPawnClass = AVidaLocaCharacter::StaticClass();
	RemotePlayerClass = AVidaLocaCharacter::StaticClass();
}

void AVidaLocaGameMode::BeginPlay()
{
	Super::BeginPlay();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
		{
			Rt->OnWorldSnapshot.AddDynamic(this, &AVidaLocaGameMode::HandleWorldSnapshot);
			Rt->OnPlayerLeft.AddDynamic(this, &AVidaLocaGameMode::HandlePlayerLeft);
		}
	}
}

void AVidaLocaGameMode::HandleWorldSnapshot(const TArray<FVidaLocaRemotePlayer>& Players)
{
	UWorld* World = GetWorld();
	if (!World || !RemotePlayerClass)
	{
		return;
	}

	for (const FVidaLocaRemotePlayer& Remote : Players)
	{
		if (Remote.PlayerId.IsEmpty())
		{
			continue;
		}

		TObjectPtr<AVidaLocaCharacter>* Found = RemoteProxies.Find(Remote.PlayerId);
		AVidaLocaCharacter* Proxy = Found ? Found->Get() : nullptr;

		if (!IsValid(Proxy))
		{
			FActorSpawnParameters Params;
			Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
			Proxy = World->SpawnActor<AVidaLocaCharacter>(
				RemotePlayerClass,
				Remote.Location,
				FRotator(0.0f, Remote.YawDegrees, 0.0f),
				Params);
			if (Proxy)
			{
				Proxy->ConfigureAsRemoteProxy(Remote.PlayerId, Remote.DisplayName);
				RemoteProxies.Add(Remote.PlayerId, Proxy);
			}
		}

		if (IsValid(Proxy))
		{
			Proxy->SetRemoteTargetState(Remote);
		}
	}
}

void AVidaLocaGameMode::HandlePlayerLeft(const FString& PlayerId)
{
	if (TObjectPtr<AVidaLocaCharacter>* Found = RemoteProxies.Find(PlayerId))
	{
		if (IsValid(Found->Get()))
		{
			Found->Get()->Destroy();
		}
		RemoteProxies.Remove(PlayerId);
	}
}
