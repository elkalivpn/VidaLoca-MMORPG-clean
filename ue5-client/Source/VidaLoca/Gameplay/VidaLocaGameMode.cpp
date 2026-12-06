#include "VidaLocaGameMode.h"
#include "AI/VidaLocaUrbanDirector.h"
#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/PlayerController.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaPlayerController.h"
#include "Gameplay/VidaLocaPoiActor.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/PackageName.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "UI/VidaLocaHUD.h"

AVidaLocaGameMode::AVidaLocaGameMode()
{
	DefaultPawnClass = AVidaLocaCharacter::StaticClass();
	RemotePlayerClass = AVidaLocaCharacter::StaticClass();
	PlayerControllerClass = AVidaLocaPlayerController::StaticClass();
	HUDClass = AVidaLocaHUD::StaticClass();
}

void AVidaLocaGameMode::BeginPlay()
{
	Super::BeginPlay();

	if (UGameInstance* GI = GetGameInstance())
	{
		UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>();
		UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>();

		if (Api)
		{
			Api->OnManifestLoaded.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleManifestLoaded);
			Api->OnAuthCompleted.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleAuthCompleted);
			Api->OnProfileUpdated.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleProfileUpdated);
			Api->OnApiActionResult.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleApiActionResult);
			Api->FetchManifest();
		}

		if (Rt)
		{
			Rt->OnWorldSnapshot.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleWorldSnapshot);
			Rt->OnPlayerLeft.AddUniqueDynamic(this, &AVidaLocaGameMode::HandlePlayerLeft);
			Rt->OnCombatShot.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleCombatShot);
			Rt->OnCombatDamaged.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleCombatDamaged);
			Rt->OnWorldEvent.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleWorldEvent);
			Rt->OnChatMessage.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleChatMessage);
		}

		// Re-hydrate WS and street state after OpenLevel travel if already authenticated
		if (Api && !Api->GetAccessToken().IsEmpty())
		{
			if (Rt && !Rt->IsConnected())
			{
				Rt->Connect(Api->GetAccessToken());
			}
			Api->FetchStreetState();
		}
	}

	if (UWorld* World = GetWorld())
	{
		bool bHasDirector = false;
		for (TActorIterator<AVidaLocaUrbanDirector> It(World); It; ++It)
		{
			bHasDirector = true;
			break;
		}
		if (!bHasDirector)
		{
			FActorSpawnParameters Params;
			Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
			World->SpawnActor<AVidaLocaUrbanDirector>(AVidaLocaUrbanDirector::StaticClass(), FVector::ZeroVector, FRotator::ZeroRotator, Params);
		}
	}
}

AVidaLocaHUD* AVidaLocaGameMode::ResolvePrimaryHud() const
{
	if (UWorld* World = GetWorld())
	{
		if (APlayerController* PC = World->GetFirstPlayerController())
		{
			return Cast<AVidaLocaHUD>(PC->GetHUD());
		}
	}
	return nullptr;
}

void AVidaLocaGameMode::TravelToDistrictMap(const FString& ZoneId)
{
	UGameInstance* GI = GetGameInstance();
	UVidaLocaApiSubsystem* Api = GI ? GI->GetSubsystem<UVidaLocaApiSubsystem>() : nullptr;
	if (!Api)
	{
		return;
	}

	const FString TargetMapPath = Api->ResolveMapPathForZone(ZoneId);
	const FString CurrentLevel = UGameplayStatics::GetCurrentLevelName(this, true);
	const FString TargetShortName = FPackageName::GetShortName(TargetMapPath);

	if (CurrentLevel == TargetShortName)
	{
		return;
	}

	if (FPackageName::DoesPackageExist(TargetMapPath))
	{
		UGameplayStatics::OpenLevel(this, FName(*TargetShortName));
	}
	else if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		HUD->PushNarrativeFeed(FString::Printf(TEXT("Distrito activo: %s (mapa %s listo tras build UE5)"), *ZoneId, *TargetShortName));
	}
}

void AVidaLocaGameMode::HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>();
		UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>();
		if (Api && !Api->GetAccessToken().IsEmpty())
		{
			if (Rt && !Rt->IsConnected())
			{
				Rt->Connect(Api->GetAccessToken());
			}
			Api->FetchStreetState();
		}
	}

	if (!Profile.LocationId.IsEmpty())
	{
		TravelToDistrictMap(Profile.LocationId);
	}
}

void AVidaLocaGameMode::HandleManifestLoaded(const FVidaLocaClientManifest& Manifest)
{
	UWorld* World = GetWorld();
	if (!World)
	{
		return;
	}

	TSet<FString> ExistingPois;
	for (TActorIterator<AVidaLocaPoiActor> It(World); It; ++It)
	{
		ExistingPois.Add((*It)->PoiId);
	}

	for (const FVidaLocaDistrictPoi& Poi : Manifest.VerticalSlicePois)
	{
		if (Poi.PoiId.IsEmpty() || ExistingPois.Contains(Poi.PoiId))
		{
			continue;
		}
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
		if (AVidaLocaPoiActor* SpawnedPoi = World->SpawnActor<AVidaLocaPoiActor>(AVidaLocaPoiActor::StaticClass(), Poi.WorldLocationCm, FRotator::ZeroRotator, Params))
		{
			SpawnedPoi->ConfigureFromManifest(Poi);
		}
	}
}

void AVidaLocaGameMode::HandleAuthCompleted(bool bSuccess, const FString& ErrorMessage)
{
	UGameInstance* GI = GetGameInstance();
	UVidaLocaApiSubsystem* Api = GI ? GI->GetSubsystem<UVidaLocaApiSubsystem>() : nullptr;
	UVidaLocaRealtimeSubsystem* Rt = GI ? GI->GetSubsystem<UVidaLocaRealtimeSubsystem>() : nullptr;
	AVidaLocaHUD* HUD = ResolvePrimaryHud();

	if (bSuccess && Api)
	{
		if (Rt && !Rt->IsConnected())
		{
			Rt->Connect(Api->GetAccessToken());
		}
		Api->FetchStreetState();
		if (HUD)
		{
			const FVidaLocaPlayerProfile& Profile = Api->GetCachedProfile();
			const FString ZoneLabel = Profile.LocationId.IsEmpty() ? TEXT("madrid_centro") : Profile.LocationId;
			HUD->PushNarrativeFeed(FString::Printf(TEXT("Conectado como %s · %s"), *Profile.DisplayName, *ZoneLabel));
		}
	}
	else if (HUD)
	{
		HUD->PushNarrativeFeed(FString::Printf(TEXT("Error de acceso: %s"), *ErrorMessage), true);
	}
}

void AVidaLocaGameMode::HandleApiActionResult(const FString&, bool bSuccess, const FString& Message)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		if (!Message.IsEmpty())
		{
			HUD->PushNarrativeFeed(Message, !bSuccess);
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

void AVidaLocaGameMode::HandleCombatShot(const FVidaLocaCombatShot& Shot)
{
	if (TObjectPtr<AVidaLocaCharacter>* Found = RemoteProxies.Find(Shot.PlayerId))
	{
		if (IsValid(Found->Get()))
		{
			Found->Get()->SpawnRemoteShotEffects(Shot);
		}
	}
}

void AVidaLocaGameMode::HandleCombatDamaged(const FVidaLocaCombatDamage& DamageEvent)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		const FString Text = !DamageEvent.Narrative.IsEmpty()
			? DamageEvent.Narrative
			: FString::Printf(TEXT("Impacto -%d HP"), DamageEvent.Damage);
		HUD->PushNarrativeFeed(Text, DamageEvent.bKnockout);
	}
}

void AVidaLocaGameMode::HandleWorldEvent(const FVidaLocaWorldEvent& EventData)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		HUD->SetWorldEventBanner(EventData);
	}
}

void AVidaLocaGameMode::HandleChatMessage(const FString& SenderName, const FString& Message, const FString& Channel)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		HUD->PushChatEntry(SenderName, Message, Channel);
	}
}
